// File: src/pages/api/auth/setup.ts
// ============================================================
// Notesby — Onboarding Setup API Endpoint
// Creates the primary publication owner, initializes site settings,
// and issues an active session cookie. Atomic and race-safe: the
// claim happens inside a transaction guarded by an advisory lock.
// ============================================================

import type { APIRoute } from 'astro';
import { sql } from 'drizzle-orm';
import { db, ensureSchema } from '@/db';
import { users, siteSettings } from '@/db/schema';
import {
  hashPassword,
  createSession,
  markSetupCompleted,
  isSetupCompleted,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
} from '@/lib/auth';
import { ROUTES } from '@/links';
import { validatePassword } from '@/lib/password-policy';
import {
  json,
  serverError,
  readJsonObject,
  isSafeUrl,
  EMAIL_REGEX,
  rateLimit,
  tooManyRequests,
  clientIp,
} from '@/lib/http';

export const prerender = false;

const SETUP_LOCK_ID = 727_001;
class AlreadySetupError extends Error {}

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  const retry = await rateLimit(`setup:${clientIp(request, clientAddress)}`, 10, 15 * 60 * 1000);
  if (retry) return tooManyRequests(retry);

  try {
    await ensureSchema();

    // Fast path: once claimed, the onboarding endpoint is permanently closed
    if (await isSetupCompleted()) throw new AlreadySetupError();

    const data = await readJsonObject(request);
    if (!data) return json({ error: 'Invalid request body.' }, 400);

    const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

    const siteTitle = text(data.siteTitle, 255);
    const authorName = text(data.authorName, 255);
    const authorBio = text(data.authorBio, 2000) || null;
    const domainRaw = text(data.domain, 255);
    const avatarRaw = text(data.avatarUrl, 1000);
    const email = text(data.email, 255).toLowerCase();
    const password = typeof data.password === 'string' ? data.password : '';

    if (!siteTitle) return json({ error: 'Publication title is required.' }, 400);
    if (!authorName) return json({ error: 'Author name is required.' }, 400);
    if (!EMAIL_REGEX.test(email)) return json({ error: 'A valid email address is required.' }, 400);
    const passwordError = validatePassword(password);
    if (passwordError) return json({ error: passwordError }, 400);
    if (domainRaw && !isSafeUrl(domainRaw)) {
      return json({ error: 'Domain must be a valid http(s) URL.' }, 400);
    }
    if (avatarRaw && !isSafeUrl(avatarRaw, true)) {
      return json({ error: 'Avatar must be a valid image URL.' }, 400);
    }
    const domain = domainRaw || null;
    const avatarUrl = avatarRaw || null;

    const passwordHash = await hashPassword(password);

    const newUser = await db.transaction(async (tx) => {
      // Serialise concurrent setup attempts, then re-check inside the lock
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${SETUP_LOCK_ID})`);

      const [existing] = await tx.select({ id: users.id }).from(users).limit(1);
      const [flag] = await tx
        .select({ done: siteSettings.isSetupCompleted })
        .from(siteSettings)
        .limit(1);
      if (existing || flag?.done) throw new AlreadySetupError();

      const [created] = await tx
        .insert(users)
        .values({ name: authorName, email, passwordHash, role: 'admin' })
        .returning();

      const settingsValues = {
        isSetupCompleted: true,
        siteTitle,
        authorName,
        ...(authorBio ? { authorBio } : {}),
        ...(domain ? { domain } : {}),
        ...(avatarUrl ? { authorAvatar: avatarUrl } : {}),
      };
      await tx
        .insert(siteSettings)
        .values({ id: 1, ...settingsValues })
        .onConflictDoUpdate({
          target: siteSettings.id,
          set: { ...settingsValues, updatedAt: new Date() },
        });

      return created;
    });

    markSetupCompleted();
    const session = await createSession(newUser.id);

    cookies.set(SESSION_COOKIE_NAME, session.token, {
      path: '/',
      httpOnly: true,
      secure: import.meta.env.PROD,
      sameSite: 'lax',
      maxAge: SESSION_MAX_AGE_SECONDS,
    });

    return json({ success: true, redirect: ROUTES.ADMIN.ROOT });
  } catch (err) {
    if (err instanceof AlreadySetupError) {
      return json({ error: 'Publication setup has already been completed.' }, 403);
    }
    return serverError('auth:setup', err, 'Failed to initialize publication.');
  }
};
