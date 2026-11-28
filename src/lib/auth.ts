// File: src/lib/auth.ts
// ============================================================
// Notesby — Authentication & Session Management
// Type-safe session tokens, bcrypt password hashing, and user queries.
// ============================================================

import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { eq, and, gt, lt, count } from 'drizzle-orm';
import { db } from '@/db';
import { users, sessions, siteSettings, type User, type Session } from '@/db/schema';

export const SESSION_COOKIE_NAME = 'notesby_session';
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

/** Session tokens are exactly 32 random bytes, hex encoded. Anything else is rejected before any DB work. */
const TOKEN_RE = /^[0-9a-f]{64}$/;

/**
 * Hash password securely with bcrypt
 */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

/**
 * Verify plaintext password against stored hash
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

// Precomputed hash used to equalise login timing when the email is unknown,
// preventing account enumeration through response-time differences.
const DUMMY_HASH = bcrypt.hashSync('notesby-timing-equaliser', 12);

export async function verifyPasswordOrDummy(
  password: string,
  hash: string | undefined
): Promise<boolean> {
  const ok = await bcrypt.compare(password, hash ?? DUMMY_HASH);
  return hash ? ok : false;
}

/** Session tokens are stored hashed so a database leak cannot be replayed as live sessions. */
function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Generate a cryptographically secure random session token
 */
export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Create a new user session in the database
 */
export async function createSession(userId: string): Promise<Session> {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);

  const [session] = await db
    .insert(sessions)
    .values({
      userId,
      token: hashToken(token),
      expiresAt,
    })
    .returning();

  // Opportunistic cleanup of expired sessions (cheap, indexed on unique token scan avoided)
  if (Math.random() < 0.05) {
    db.delete(sessions)
      .where(lt(sessions.expiresAt, new Date()))
      .catch((err) => console.warn('[auth] Expired session cleanup failed:', err));
  }

  // The raw token is returned for the cookie only; the database holds its hash.
  return { ...session, token };
}

/**
 * Validate a session token from request cookie
 */
export async function validateSession(
  token: string
): Promise<{ user: User; session: Session } | null> {
  if (!token || typeof token !== 'string' || !TOKEN_RE.test(token)) return null;

  const now = new Date();
  const result = await db
    .select({
      user: users,
      session: sessions,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.token, hashToken(token)), gt(sessions.expiresAt, now)))
    .limit(1);

  if (result.length === 0) {
    return null;
  }

  return result[0];
}

/**
 * Invalidate a session token on logout
 */
export async function invalidateSession(token: string): Promise<void> {
  if (!token || !TOKEN_RE.test(token)) return;
  await db.delete(sessions).where(eq(sessions.token, hashToken(token)));
}

// Setup is a one-way transition (never reverts), so a positive result is cached
// for the life of the process, saving two queries on every request.
let setupCompletedCache = false;

/**
 * Check whether the publication has been claimed and setup
 */
export async function isSetupCompleted(): Promise<boolean> {
  if (setupCompletedCache) return true;
  try {
    const [settings] = await db.select().from(siteSettings).where(eq(siteSettings.id, 1)).limit(1);

    if (settings?.isSetupCompleted) {
      setupCompletedCache = true;
      return true;
    }

    const [{ total }] = await db.select({ total: count() }).from(users);
    if (total > 0) {
      setupCompletedCache = true;
      return true;
    }
    return false;
  } catch (error) {
    // Fail closed: callers must never treat a database outage as "setup not completed",
    // which would expose the unauthenticated onboarding surface.
    console.error('Error checking setup status:', error);
    throw error;
  }
}

export function markSetupCompleted(): void {
  setupCompletedCache = true;
}
