// File: src/lib/indexing.ts
// ============================================================
// Notesby — Search Indexing Policy
// Decides whether a given request host may appear in search results.
// Only the publication's real production domain is indexable; staging
// services, Cloud Run *.run.app URLs, previews and localhost never are.
// Domain-agnostic: no site-specific hostnames live in the code.
// ============================================================

import { db } from '@/db';
import { siteSettings } from '@/db/schema';
import { eq } from 'drizzle-orm';

/** Strongest, broadest directive — applied to every response of a non-indexable host. */
export const NOINDEX_DIRECTIVE = 'noindex, nofollow, noarchive, nosnippet, noimageindex';
/** For private/utility pages that must never be indexed even on the production domain. */
export const NOINDEX_PRIVATE_DIRECTIVE = 'noindex, nofollow';

const PLACEHOLDER_HOSTS = new Set(['example.com', 'www.example.com', 'localhost', '127.0.0.1']);
const NON_PRODUCTION_ENVS = /^(staging|stage|preview|development|dev|test|qa)$/i;
const NON_PRODUCTION_SERVICE = /(staging|stage|preview|\bdev\b|-dev\b|\btest\b|-test\b|\bqa\b)/i;

/** Extracts a normalised lowercase hostname (no port) from a URL or bare host. */
export function normalizeHost(value: string | null | undefined): string | null {
  if (!value) return null;
  const raw = value.trim();
  if (!raw) return null;
  try {
    return new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`
    ).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** True when the *deployment itself* is declared (or named) as non-production. */
export function isNonProductionDeployment(env: NodeJS.ProcessEnv = process.env): boolean {
  const appEnv = (env.APP_ENV || '').trim();
  if (appEnv && NON_PRODUCTION_ENVS.test(appEnv)) return true;
  // Safety net if APP_ENV was forgotten: Cloud Run exposes the service name as K_SERVICE.
  const service = (env.K_SERVICE || '').trim();
  return Boolean(service && NON_PRODUCTION_SERVICE.test(service));
}

/** Hosts allowed to be indexed: configured domain, PUBLIC_SITE_URL, INDEXABLE_HOSTS (+ www twin). */
export function getIndexableHosts(
  configuredDomain: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env
): Set<string> {
  const candidates = [
    normalizeHost(configuredDomain),
    normalizeHost(env.PUBLIC_SITE_URL),
    ...(env.INDEXABLE_HOSTS || '').split(',').map((h) => normalizeHost(h)),
  ];
  const hosts = new Set<string>();
  for (const host of candidates) {
    if (!host || PLACEHOLDER_HOSTS.has(host) || host.endsWith('.run.app')) continue;
    hosts.add(host);
    hosts.add(host.startsWith('www.') ? host.slice(4) : `www.${host}`);
  }
  return hosts;
}

/**
 * Fail-closed decision: indexable only on a non-staging deployment AND when the request
 * host is one of the production hosts. Unknown/unconfigured => not indexable.
 */
export function isIndexableHost(
  requestHost: string | null | undefined,
  configuredDomain: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (isNonProductionDeployment(env)) return false;
  const host = normalizeHost(requestHost);
  if (!host) return false;
  return getIndexableHosts(configuredDomain, env).has(host);
}

/**
 * Hostnames the client actually addressed. Astro's Node adapter reports `localhost` for
 * `Astro.url` unless `security.allowedDomains` is configured, so we read the headers directly.
 * Both Host and X-Forwarded-Host (when present) are returned.
 */
export function requestHostnames(request: Request): string[] {
  const hosts: string[] = [];
  for (const name of ['host', 'x-forwarded-host']) {
    const first = request.headers.get(name)?.split(',')[0];
    const host = normalizeHost(first);
    if (host) hosts.push(host);
  }
  return hosts;
}

/**
 * Request-level decision. EVERY host header present must be an allowed production host,
 * so a mismatching or spoofed forwarded host can only ever push the result toward noindex.
 */
export function isIndexableRequest(
  request: Request,
  configuredDomain: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const hosts = requestHostnames(request);
  return hosts.length > 0 && hosts.every((h) => isIndexableHost(h, configuredDomain, env));
}

// ---- Cached domain lookup (middleware runs on every request; keep it off the hot path) ----
let cachedDomain: { value: string | null; at: number } | null = null;
const DOMAIN_TTL_MS = 60_000;

export async function getConfiguredDomain(): Promise<string | null> {
  const now = Date.now();
  if (cachedDomain && now - cachedDomain.at < DOMAIN_TTL_MS) return cachedDomain.value;
  try {
    const [row] = await db
      .select({ domain: siteSettings.domain })
      .from(siteSettings)
      .where(eq(siteSettings.id, 1))
      .limit(1);
    cachedDomain = { value: row?.domain ?? null, at: now };
  } catch {
    // Keep serving the last known value; with none, env hosts (PUBLIC_SITE_URL) still apply.
    cachedDomain = { value: cachedDomain?.value ?? null, at: now - DOMAIN_TTL_MS + 5_000 };
  }
  return cachedDomain.value;
}

/** Convenience for middleware: is this request allowed to be indexed? */
export async function isIndexableRequestCached(request: Request): Promise<boolean> {
  if (isNonProductionDeployment()) return false;
  return isIndexableRequest(request, await getConfiguredDomain());
}
