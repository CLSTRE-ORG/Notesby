// File: src/pages/api/subscribe.ts
// ============================================================
// Notesby — Public Email Subscription Endpoint
// POST: Capture email opt-in, store in subscribers table.
// No auth required. Rate-limited; deduplicates on unique email.
// ============================================================

import type { APIRoute } from 'astro';
import { db } from '@/db';
import { subscribers } from '@/db/schema';
import { ROUTES } from '@/links';
import {
  json,
  serverError,
  readJsonObject,
  EMAIL_REGEX,
  rateLimit,
  tooManyRequests,
  clientIp,
} from '@/lib/http';

export const prerender = false;

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const retry = await rateLimit(
    `subscribe:${clientIp(request, clientAddress)}`,
    10,
    10 * 60 * 1000
  );
  if (retry) return tooManyRequests(retry);

  try {
    const body = await readJsonObject(request);
    if (!body) return json({ error: 'Invalid request.' }, 400);

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const source = body.source === 'popup' ? 'popup' : 'section';

    if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
      return json({ error: 'Please enter a valid email address.' }, 400);
    }

    // Duplicate emails are a silent success (no enumeration of existing subscribers)
    await db.insert(subscribers).values({ email, source }).onConflictDoNothing({
      target: subscribers.email,
    });

    return json({ success: true, redirect: ROUTES.SUBSCRIBE_CONFIRMED });
  } catch (err) {
    return serverError('subscribe', err, 'Something went wrong. Please try again.');
  }
};
