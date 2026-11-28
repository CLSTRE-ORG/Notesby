// File: src/lib/http.ts
// ============================================================
// Notesby — HTTP Helpers
// Consistent JSON responses, safe error handling, input validation
// primitives, and a lightweight in-memory rate limiter (no Redis).
// ============================================================

import { createHash } from 'node:crypto';
import { client } from '@/db';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MAX_JSON_BYTES = 2 * 1024 * 1024; // 2 MB — generous for long essays

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });
}

export const unauthorized = () => json({ error: 'Unauthorized' }, 401);

/**
 * Log the real error server-side; return a generic message to the client so
 * database / filesystem / connection details never leak.
 */
export function serverError(context: string, err: unknown, publicMessage: string): Response {
  console.error(`[${context}]`, err);
  return json({ error: publicMessage }, 500);
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

/**
 * Read a request body as text with a HARD byte cap. Streams the body so a chunked request
 * with no (or a lying) Content-Length can never buffer more than `maxBytes` in memory.
 * Returns null when the body is missing or too large.
 */
export async function readBodyTextCapped(
  request: Request,
  maxBytes = MAX_JSON_BYTES
): Promise<string | null> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) return null;

  const reader = request.body?.getReader();
  if (!reader) return null;

  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Parse a JSON object body. Returns null for malformed JSON, non-objects
 * (arrays, primitives, null), missing bodies or oversized payloads.
 */
export async function readJsonObject(
  request: Request,
  maxBytes = MAX_JSON_BYTES
): Promise<Record<string, unknown> | null> {
  try {
    const text = await readBodyTextCapped(request, maxBytes);
    if (text === null) return null;
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Accepts absolute http(s) URLs, plus same-origin relative paths ("/images/x.png")
 * when allowRelative is set. Rejects javascript:, data:, protocol-relative, etc.
 */
export function isSafeUrl(value: string, allowRelative = false): boolean {
  const v = value.trim();
  if (!v) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\s]/.test(v)) return false;
  if (allowRelative && v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\')) {
    return true;
  }
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Escape a value for safe inclusion in a CSV cell (also neutralises formula injection). */
export function csvCell(value: string): string {
  let v = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

// ------------------------------------------------------------
// Rate limiting. Primary store is PostgreSQL so every Cloud Run instance shares
// one counter (atomic upsert, no Redis). If the database is unreachable the
// limiter degrades to a per-instance in-memory window instead of failing open.
// ------------------------------------------------------------
interface Bucket {
  count: number;
  resetAt: number;
}
const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 10_000;

function memoryRateLimit(key: string, limit: number, windowMs: number): number {
  const now = Date.now();
  if (buckets.size > MAX_BUCKETS) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    if (buckets.size > MAX_BUCKETS) buckets.clear();
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return 0;
  }
  bucket.count++;
  return bucket.count > limit ? Math.ceil((bucket.resetAt - now) / 1000) : 0;
}

/** Keys may contain emails/IPs, so only a SHA-256 digest is ever persisted. */
function digestKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

/**
 * Counts one hit for `key`. Returns 0 when allowed, otherwise the seconds to wait.
 */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<number> {
  try {
    const rows = await client<{ count: number; wait: number }[]>`
      INSERT INTO rate_limits (key, count, reset_at)
      VALUES (${digestKey(key)}, 1, now() + (${windowMs} * interval '1 millisecond'))
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN rate_limits.reset_at <= now() THEN 1 ELSE rate_limits.count + 1 END,
        reset_at = CASE WHEN rate_limits.reset_at <= now()
                        THEN EXCLUDED.reset_at ELSE rate_limits.reset_at END
      RETURNING count, CEIL(EXTRACT(EPOCH FROM (reset_at - now())))::int AS wait`;

    // ~1% of calls prune expired rows so the table stays tiny
    if (Math.random() < 0.01) {
      client`DELETE FROM rate_limits WHERE reset_at < now() - interval '1 hour'`.catch(() => {});
    }
    const row = rows[0];
    return row.count > limit ? Math.max(1, row.wait) : 0;
  } catch (err) {
    console.warn('[rateLimit] Database limiter unavailable, using in-memory fallback:', err);
    return memoryRateLimit(key, limit, windowMs);
  }
}

/**
 * Read-only check: seconds to wait if `key` has already reached `limit` hits, else 0.
 * Lets callers count only *failures* (peek first, increment with rateLimit on failure).
 */
export async function rateLimitPeek(key: string, limit: number): Promise<number> {
  try {
    const rows = await client<{ count: number; wait: number }[]>`
      SELECT count, CEIL(EXTRACT(EPOCH FROM (reset_at - now())))::int AS wait
      FROM rate_limits WHERE key = ${digestKey(key)} AND reset_at > now()`;
    const row = rows[0];
    return row && row.count >= limit ? Math.max(1, row.wait) : 0;
  } catch {
    const b = buckets.get(key);
    return b && b.resetAt > Date.now() && b.count >= limit
      ? Math.ceil((b.resetAt - Date.now()) / 1000)
      : 0;
  }
}

export async function clearRateLimit(key: string): Promise<void> {
  buckets.delete(key);
  try {
    await client`DELETE FROM rate_limits WHERE key = ${digestKey(key)}`;
  } catch {
    // Best effort
  }
}

export function tooManyRequests(retryAfterSeconds: number): Response {
  return json({ error: 'Too many requests. Please try again shortly.' }, 429, {
    'Retry-After': String(retryAfterSeconds),
  });
}

/**
 * Client IP that a caller cannot spoof. Proxies *append* to X-Forwarded-For, so the
 * leftmost entries are attacker-controlled; we count back from the right by the number
 * of trusted proxy hops (Cloud Run: 1, override with TRUSTED_PROXY_HOPS).
 */
export function clientIp(request: Request, fallback?: string): string {
  const fwd = request.headers.get('x-forwarded-for');
  if (fwd) {
    const parts = fwd
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    const hops = Math.max(1, Number(process.env.TRUSTED_PROXY_HOPS || 1));
    const ip = parts[Math.max(0, parts.length - hops)];
    if (ip) return ip.slice(0, 64);
  }
  return fallback || 'unknown';
}
