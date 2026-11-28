// File: src/middleware.ts
// ============================================================
// Notesby — Authentication & Route Guard Middleware
// Enforces setup state, validates sessions, protects admin/API routes,
// and applies baseline security headers to every response.
// ============================================================

import { defineMiddleware } from 'astro:middleware';
import { isSetupCompleted, validateSession, SESSION_COOKIE_NAME } from '@/lib/auth';
import { ROUTES } from '@/links';
import { ensureSchema } from '@/db';
import {
  isIndexableRequestCached,
  NOINDEX_DIRECTIVE,
  NOINDEX_PRIVATE_DIRECTIVE,
} from '@/lib/indexing';

const PROTECTED_API_PREFIXES = ['/api/notes', '/api/settings', '/api/subscribers'];

function withSecurityHeaders(response: Response, isPrivate: boolean): Response {
  const h = response.headers;
  const set = (k: string, v: string) => {
    try {
      if (!h.has(k)) h.set(k, v);
    } catch {
      // Immutable headers (e.g. proxied Response) — skip silently
    }
  };
  set('X-Content-Type-Options', 'nosniff');
  set('X-Frame-Options', 'SAMEORIGIN');
  set('Referrer-Policy', 'strict-origin-when-cross-origin');
  set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  set('Cross-Origin-Opener-Policy', 'same-origin');
  if (import.meta.env.PROD) {
    set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  // Admin pages and authenticated APIs must never be cached by browsers or proxies
  if (isPrivate) set('Cache-Control', 'no-store');
  return response;
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF defence for every state-changing request (forms *and* JSON APIs).
 * Browsers always attach Origin to cross-site writes; hosts are compared (not schemes)
 * so TLS termination in front of Cloud Run cannot cause false rejections.
 */
function isCrossSiteWrite(request: Request): boolean {
  if (!UNSAFE_METHODS.has(request.method)) return false;
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      // url.host is NOT used: Astro reports "localhost" there behind a proxy.
      const allowed = new Set(
        [request.headers.get('x-forwarded-host'), request.headers.get('host')]
          .filter((h): h is string => Boolean(h))
          .map((h) => h.split(',')[0].trim().toLowerCase())
      );
      return !allowed.has(originHost);
    } catch {
      return true; // "null" or malformed Origin on a write
    }
  }
  const fetchSite = request.headers.get('sec-fetch-site');
  return fetchSite === 'cross-site';
}

function unauthorizedJson(): Response {
  return new Response(JSON.stringify({ error: 'Unauthorized' }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  });
}

const guard = defineMiddleware(async (context, next) => {
  const { url, cookies, redirect, locals } = context;
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;

  const isAdminPath = pathname === '/admin' || pathname.startsWith('/admin/');
  const isProtectedApi = PROTECTED_API_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
  const isUploadApi = pathname === '/api/upload';
  const isPrivate =
    isAdminPath || isProtectedApi || isUploadApi || pathname.startsWith('/api/auth');

  // Errors thrown by downstream pages/endpoints keep Astro's normal 500 handling;
  // only failures in the guard logic itself degrade to a 503.
  let downstreamError: unknown = null;
  const runNext = async () => {
    try {
      return await next();
    } catch (err) {
      downstreamError = err;
      throw err;
    }
  };

  if (isCrossSiteWrite(context.request)) {
    return withSecurityHeaders(
      new Response(JSON.stringify({ error: 'Cross-site request blocked' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }),
      true
    );
  }

  try {
    await ensureSchema();

    // Root route aliases for quick accessibility
    if (pathname === '/setup') return redirect(ROUTES.ADMIN.SETUP);
    if (pathname === '/login') return redirect(ROUTES.ADMIN.LOGIN);

    const needsSetupState = isAdminPath || isProtectedApi || isUploadApi;
    const setupDone = needsSetupState ? await isSetupCompleted() : true;

    const resolveSession = async () => {
      const token = cookies.get(SESSION_COOKIE_NAME)?.value;
      if (!token) return null;
      const data = await validateSession(token);
      if (!data) cookies.delete(SESSION_COOKIE_NAME, { path: '/' });
      return data;
    };

    if (isAdminPath) {
      // 1. Setup page: once claimed, it is permanently closed
      if (pathname === ROUTES.ADMIN.SETUP) {
        return withSecurityHeaders(
          setupDone ? redirect(ROUTES.ADMIN.LOGIN) : await runNext(),
          true
        );
      }

      // Until setup completes, every admin route funnels into onboarding
      if (!setupDone) return redirect(ROUTES.ADMIN.SETUP);

      // 2. Login page: skip straight to the studio when already signed in
      if (pathname === ROUTES.ADMIN.LOGIN) {
        const session = await resolveSession();
        if (session) return redirect(ROUTES.ADMIN.ROOT);
        return withSecurityHeaders(await runNext(), true);
      }

      // 3. Password recovery page is public
      if (pathname === ROUTES.ADMIN.RESET_PASSWORD) {
        return withSecurityHeaders(await runNext(), true);
      }

      // 4. Everything else under /admin requires a valid session
      const session = await resolveSession();
      if (!session) return redirect(ROUTES.ADMIN.LOGIN);
      locals.user = session.user;
      locals.session = session.session;
    } else if (isProtectedApi || (isUploadApi && setupDone)) {
      // Protected APIs. /api/upload is open only during the initial setup wizard.
      const session = await resolveSession();
      if (!session) return withSecurityHeaders(unauthorizedJson(), true);
      locals.user = session.user;
      locals.session = session.session;
    }

    return withSecurityHeaders(await runNext(), isPrivate);
  } catch (err) {
    if (downstreamError) throw err;
    console.error('[middleware] Request failed:', err);
    return withSecurityHeaders(
      new Response(JSON.stringify({ error: 'Service temporarily unavailable' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '5' },
      }),
      true
    );
  }
});

const PRIVATE_PATH =
  /^\/(admin|api\/(auth|notes|settings|subscribers|upload|setup)|subscribe\/|setup$|login$)/;

/**
 * Applies X-Robots-Tag to every response. This header works for HTML *and* non-HTML
 * (images, JSON, feeds), so staging/preview hosts can never be indexed, whatever the content.
 *  - Non-indexable host (staging, *.run.app, localhost, unknown) => full noindex directive.
 *  - Private/utility paths and error responses => noindex even on the production domain.
 */
export const onRequest = defineMiddleware(async (context, next) => {
  const response = (await guard(context, next)) as Response;
  try {
    const { pathname } = context.url;
    let directive: string | null = null;
    if (!(await isIndexableRequestCached(context.request))) {
      directive = NOINDEX_DIRECTIVE;
    } else if (PRIVATE_PATH.test(pathname) || response.status >= 400) {
      directive = NOINDEX_PRIVATE_DIRECTIVE;
    }
    if (directive) response.headers.set('X-Robots-Tag', directive);
  } catch (err) {
    // Redirects can carry immutable headers; they have no indexable body anyway.
    if (!(err instanceof TypeError)) console.warn('[middleware] X-Robots-Tag not applied:', err);
  }
  return response;
});
