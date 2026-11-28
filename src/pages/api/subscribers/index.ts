// File: src/pages/api/subscribers/index.ts
// ============================================================
// Notesby — Subscribers List Endpoint (Authenticated)
// GET: Returns the subscriber list for the admin portal.
// Authentication is enforced by middleware; re-checked here defensively.
// ============================================================

import type { APIRoute } from 'astro';
import { db } from '@/db';
import { subscribers } from '@/db/schema';
import { desc } from 'drizzle-orm';
import { json, unauthorized, serverError } from '@/lib/http';

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return unauthorized();

  try {
    const list = await db
      .select({
        id: subscribers.id,
        email: subscribers.email,
        source: subscribers.source,
        createdAt: subscribers.createdAt,
      })
      .from(subscribers)
      .orderBy(desc(subscribers.createdAt));

    return json({ success: true, subscribers: list, total: list.length }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    return serverError('subscribers:list', err, 'Failed to fetch subscribers');
  }
};
