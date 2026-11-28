// File: src/middleware.ts
// ============================================================
// Notesby — Authentication, Route Guard & Response Hardening Middleware
// - Enforces setup state, validates sessions, protects admin routes.
// - API is DEFAULT-DENY: every /api/* route requires a session unless it
//   is explicitly allow-listed below, so a new endpoint can never be
//   exposed by accident.
// - Blocks cross-site writes (CSRF), oversized bodies and odd paths.
// - Applies security headers and search-indexing directives (staging,
//   preview and *.run.app hosts are never indexable).
// ============================================================

import { defineMiddleware } from 'astro:middleware';
import type { APIContext, MiddlewareNext } from 'astro';
import { isSetupCompleted, validateSession, SESSION_COOKIE_NAME } from '@/lib/auth';
import { ROUTES } from '@/links';
import { ensureSchema } from '@/db';
import { json } from '@/lib/http';
import {
  isIndexableRequestCached,
  NOINDEX_DIRECTIVE,
  NOINDEX_PRIVATE_DIRECTIVE,
} from '@/lib/indexing';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Largest accepted request body (JSON). Long essays are the biggest legitimate payload. */
const MAX_BODY_BYTES = 2 * 1024 * 1024;
/** Image uploads are capped at 5 MB by the route itself; this allows multipart overhead. */
const MAX_UPLOAD_BODY_BYTES = 6 * 1024 * 1024;

/** API routes reachable without a session. Everything else under /api requires one. */
const PUBLIC_API = [
  /^\/api\/auth\/(login|logout|setup)$/,
  /^\/api\/subscribe$/,
  /^\/api\/setup\/health$/,
  /^\/api\/media\/.+/,
];
/** Routes that perform their own authentication (open only until the first admin exists). */
const SELF_AUTHENTICATED_API = /^\/api\/upload$/;

/** Paths that must never be indexed, even on the production domain. */
const PRIVATE_PATH = /^\/(admin|api\/|subscribe\/|setup$|login$)/;

/**
 * Canonical form used for every routing decision: decoded, lowercase, no duplicate or trailing
 * slashes. Prevents guard bypasses via encoded, mixed-case or doubled-slash paths.
 * Returns null for malformed encodings.
 */
function normalizePath(pathname: string): string | null {
  try {
    const decoded = decodeURIComponent(pathname)
      .toLowerCase()
      .replace(/\/{2,}/g, '/');
    return decoded.length > 1 ? decoded.replace(/\/+$/, '') : decoded;
  } catch {
    return null;
  }
}

/**
 * CSRF defence for every state-changing request (forms *and* JSON APIs).
 * Browsers always attach Origin to cross-site writes. Hosts are compared (not schemes) and
 * Astro's own `url.host` is NOT used: behind Cloud Run's proxy it reports "localhost".
 */
function isCrossSiteWrite(request: Request): boolean {
  if (SAFE_METHODS.has(request.method)) return false;
  const origin = request.headers.get('origin');
  if (origin) {
    let originHost: string;
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      return true; // "null" or malformed Origin on a write
    }
    const allowed = [request.headers.get('x-forwarded-host'), request.headers.get('host')]
      .filter((h): h is string => Boolean(h))
      .map((h) => h.split(',')[0].trim().toLowerCase());
    return !allowed.includes(originHost);
  }
  return request.headers.get('sec-fetch-site') === 'cross-site';
}

async function sessionFrom(context: APIContext) {
  const token = context.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const data = await validateSession(token);
  if (!data) context.cookies.delete(SESSION_COOKIE_NAME, { path: '/' });
  return data;
}

async function guard(context: APIContext, next: MiddlewareNext, path: string): Promise<Response> {
  const { request, redirect, locals } = context;

  // Root route aliases for quick accessibility
  if (path === '/setup') return redirect(ROUTES.ADMIN.SETUP);
  if (path === '/login') return redirect(ROUTES.ADMIN.LOGIN);

  const isApi = path === '/api' || path.startsWith('/api/');
  const isAdmin = path === '/admin' || path.startsWith('/admin/');

  // Cross-site writes are rejected everywhere, before any other work.
  if (isCrossSiteWrite(request)) {
    return json({ error: 'Cross-site request blocked.' }, 403);
  }

  // Cheap body-size gate (routes additionally enforce hard caps while streaming).
  if (!SAFE_METHODS.has(request.method)) {
    const limit = SELF_AUTHENTICATED_API.test(path) ? MAX_UPLOAD_BODY_BYTES : MAX_BODY_BYTES;
    const declared = Number(request.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > limit) {
      return json({ error: 'Request body is too large.' }, 413);
    }
  }

  if (isAdmin) {
    const setupDone = await isSetupCompleted();

    // Setup page: once the publication is claimed it is permanently closed
    if (path === ROUTES.ADMIN.SETUP) {
      return setupDone ? redirect(ROUTES.ADMIN.LOGIN) : next();
    }

    // Until setup completes, every admin route funnels into onboarding
    if (!setupDone) return redirect(ROUTES.ADMIN.SETUP);

    // Login page: skip straight to the studio when already signed in
    if (path === ROUTES.ADMIN.LOGIN) {
      return (await sessionFrom(context)) ? redirect(ROUTES.ADMIN.ROOT) : next();
    }

    // Password recovery page is public
    if (path === ROUTES.ADMIN.RESET_PASSWORD) return next();

    // Everything else under /admin requires a valid session
    const data = await sessionFrom(context);
    if (!data) return redirect(ROUTES.ADMIN.LOGIN);
    locals.user = data.user;
    locals.session = data.session;
    return next();
  }

  if (isApi) {
    if (PUBLIC_API.some((re) => re.test(path))) return next();

    const data = await sessionFrom(context);
    if (data) {
      locals.user = data.user;
      locals.session = data.session;
    } else if (SELF_AUTHENTICATED_API.test(path)) {
      // /api/upload decides for itself (open only during first-run setup)
      if (await isSetupCompleted()) return json({ error: 'Unauthorized' }, 401);
    } else {
      return json({ error: 'Unauthorized' }, 401);
    }
  }

  return next();
}

/** Security headers, cache policy and search-indexing directives for every response. */
async function applyHeaders(
  response: Response,
  path: string,
  method: string,
  request: Request
): Promise<Response> {
  const isPrivate = path.startsWith('/admin') || path.startsWith('/api/');
  const isMedia = path.startsWith('/api/media/') || path.startsWith('/uploads/');

  let robots: string | null = null;
  try {
    if (!(await isIndexableRequestCached(request))) robots = NOINDEX_DIRECTIVE;
    else if (PRIVATE_PATH.test(path) || response.status >= 400) robots = NOINDEX_PRIVATE_DIRECTIVE;
  } catch (err) {
    console.warn('[middleware] Could not evaluate indexing policy; defaulting to noindex:', err);
    robots = NOINDEX_DIRECTIVE;
  }

  try {
    const h = response.headers;
    h.set('X-Content-Type-Options', 'nosniff');
    h.set('X-Frame-Options', 'DENY');
    h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    h.set('Cross-Origin-Opener-Policy', 'same-origin');
    // Baseline CSP (responses may set a stricter one, e.g. media); inline scripts stay allowed
    // because Astro emits them, so this focuses on framing, <base>, plugins and form targets.
    if (!h.has('Content-Security-Policy')) {
      h.set(
        'Content-Security-Policy',
        "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'"
      );
    }
    if (import.meta.env.PROD) {
      h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    if (robots) h.set('X-Robots-Tag', robots);

    if (isPrivate && !isMedia && !h.has('Cache-Control')) {
      // Admin pages and authenticated APIs must never be cached
      h.set('Cache-Control', 'no-store');
    } else if (
      !isPrivate &&
      method === 'GET' &&
      response.status === 200 &&
      !h.has('Cache-Control') &&
      !h.has('Set-Cookie') &&
      (h.get('Content-Type') || '').startsWith('text/html')
    ) {
      // Public HTML: browsers revalidate, shared caches/CDNs may serve briefly (efficiency)
      h.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
    }
  } catch {
    // Redirect/proxied responses can carry immutable headers; they have no body to protect.
  }
  return response;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const path = normalizePath(context.url.pathname);
  if (path === null) return new Response('Bad Request', { status: 400 });

  // Errors thrown by downstream pages/endpoints keep Astro's normal 500 handling;
  // only failures in the guard logic itself degrade to a 503.
  let downstream = false;
  const trackedNext: MiddlewareNext = (...args) => {
    downstream = true;
    return next(...args);
  };

  try {
    await ensureSchema();
    const response = await guard(context, trackedNext, path);
    return await applyHeaders(response, path, context.request.method, context.request);
  } catch (err) {
    if (downstream) throw err;
    console.error('[middleware] Guard check failed:', err);
    const isApi = path.startsWith('/api/');
    return applyHeaders(
      isApi
        ? json({ error: 'Service temporarily unavailable.' }, 503, { 'Retry-After': '5' })
        : new Response('Service temporarily unavailable.', {
            status: 503,
            headers: { 'Retry-After': '5', 'Content-Type': 'text/plain; charset=utf-8' },
          }),
      path,
      context.request.method,
      context.request
    );
  }
});
