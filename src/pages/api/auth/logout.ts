// File: src/pages/api/auth/logout.ts
// ============================================================
// Notesby — Authentication Logout API Endpoint
// Invalidates active session and removes session cookie.
// ============================================================

import type { APIRoute } from 'astro';
import { invalidateSession, SESSION_COOKIE_NAME } from '@/lib/auth';
import { ROUTES } from '@/links';

export const prerender = false;

// POST only: a GET (link, <img>, prefetch) from another site must never end a session.
// Cross-origin form POSTs are rejected by Astro's checkOrigin before reaching this handler.
export const GET: APIRoute = async () =>
  new Response(null, { status: 405, headers: { Allow: 'POST' } });

export const POST: APIRoute = async ({ cookies, redirect }) => {
  const sessionToken = cookies.get(SESSION_COOKIE_NAME)?.value;

  if (sessionToken) {
    await invalidateSession(sessionToken);
  }

  cookies.delete(SESSION_COOKIE_NAME, {
    path: '/',
  });

  // 303 makes the browser follow the redirect with GET
  return redirect(ROUTES.ADMIN.LOGIN, 303);
};
