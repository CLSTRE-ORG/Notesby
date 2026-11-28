// File: src/pages/api/auth/login.ts
// ============================================================
// Notesby — Authentication Login API Endpoint
// Verifies credentials, generates session token, and sets cookie.
// Rate-limited and timing-equalised against brute force & enumeration.
// ============================================================

import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';
import {
  verifyPasswordOrDummy,
  createSession,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
} from '@/lib/auth';
import { ROUTES } from '@/links';
import {
  json,
  serverError,
  readJsonObject,
  rateLimit,
  rateLimitPeek,
  clearRateLimit,
  tooManyRequests,
  clientIp,
} from '@/lib/http';

export const prerender = false;

const WINDOW_MS = 15 * 60 * 1000;
// Sign-in accepts generous input (older accounts may predate the current password policy);
// the cap only stops oversized payloads from burning CPU in bcrypt.
const MAX_LOGIN_PASSWORD_LENGTH = 256;
const PAIR_MAX_FAILURES = 5;
const ACCOUNT_SLOWDOWN_THRESHOLD = 100; // failures per hour across all IPs
const ACCOUNT_SLOWDOWN_MS = 2500;

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  const ip = clientIp(request, clientAddress);

  // Coarse per-IP limit first (cheap), before any body parsing or hashing work
  const ipRetry = await rateLimit(`login:ip:${ip}`, 30, WINDOW_MS);
  if (ipRetry) return tooManyRequests(ipRetry);

  try {
    const data = await readJsonObject(request);
    const email = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : '';
    const password = typeof data?.password === 'string' ? data.password : '';

    if (!email || !password) {
      return json({ error: 'Email and password are required.' }, 400);
    }
    // bcrypt only reads the first 72 bytes; bound input so huge payloads can't burn CPU
    if (email.length > 255 || password.length > MAX_LOGIN_PASSWORD_LENGTH) {
      return json({ error: 'Invalid email or password.' }, 401);
    }

    // Layered throttling that cannot be abused to lock the real admin out:
    //  1. IP + email pair  — hard block after repeated *failures* from one source. An attacker
    //     is blocked, but the admin signing in from a different network is unaffected.
    //  2. Account-wide     — a botnet spread over many IPs only *slows* every attempt on the
    //     account; it never blocks, so the legitimate admin can always still sign in.
    const pairKey = `login:pair:${ip}:${email}`;
    const acctKey = `login:acct:${email}`;

    const pairWait = await rateLimitPeek(pairKey, PAIR_MAX_FAILURES);
    if (pairWait) return tooManyRequests(pairWait);

    if (await rateLimitPeek(acctKey, ACCOUNT_SLOWDOWN_THRESHOLD)) {
      await new Promise((resolve) => setTimeout(resolve, ACCOUNT_SLOWDOWN_MS));
    }

    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

    // Always run a bcrypt comparison so unknown emails cost the same as wrong passwords
    const isValid = await verifyPasswordOrDummy(password, user?.passwordHash);
    if (!user || !isValid) {
      await Promise.all([
        rateLimit(pairKey, PAIR_MAX_FAILURES, WINDOW_MS),
        rateLimit(acctKey, ACCOUNT_SLOWDOWN_THRESHOLD, 60 * 60 * 1000),
      ]);
      const failures = await rateLimitPeek(pairKey, PAIR_MAX_FAILURES);
      if (failures) {
        console.warn(`[security] Login blocked after repeated failures (ip=${ip}).`);
      }
      return json({ error: 'Invalid email or password.' }, 401);
    }

    await clearRateLimit(pairKey);
    const session = await createSession(user.id);

    cookies.set(SESSION_COOKIE_NAME, session.token, {
      path: '/',
      httpOnly: true,
      secure: import.meta.env.PROD,
      sameSite: 'lax',
      maxAge: SESSION_MAX_AGE_SECONDS,
    });

    return json({ success: true, redirect: ROUTES.ADMIN.ROOT }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    return serverError('auth:login', err, 'Authentication failed. Please try again.');
  }
};
