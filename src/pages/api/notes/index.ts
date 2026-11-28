// File: src/pages/api/notes/index.ts
// ============================================================
// Notesby — Notes Collection API Route
// GET: List user notes | POST: Create a new blank or titled draft
// ============================================================

import type { APIRoute } from 'astro';
import { listNotesForUser, createNoteDraft } from '@/lib/notes';
import { json, unauthorized, serverError, readJsonObject } from '@/lib/http';

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  const user = locals.user;
  if (!user) return unauthorized();

  try {
    const userNotes = await listNotesForUser(user.id, user.role);
    return json({ success: true, notes: userNotes }, 200, { 'Cache-Control': 'no-store' });
  } catch (err) {
    return serverError('notes:list', err, 'Failed to list notes');
  }
};

export const POST: APIRoute = async ({ request, locals }) => {
  const user = locals.user;
  if (!user) return unauthorized();

  try {
    // Empty / malformed body is acceptable: creates a blank draft
    const body = await readJsonObject(request);
    const title = typeof body?.title === 'string' ? body.title : undefined;

    const note = await createNoteDraft(user.id, title);
    return json({ success: true, note }, 201);
  } catch (err) {
    return serverError('notes:create', err, 'Failed to create note draft');
  }
};
