// File: src/pages/api/notes/[id].ts
// ============================================================
// Notesby — Individual Note Operations API Route
// GET: Fetch note | PUT: Auto-save / Update note | DELETE: Remove note
// ============================================================

import type { APIRoute } from 'astro';
import { getNoteById, updateNote, deleteNote, parseNoteUpdate } from '@/lib/notes';
import { json, unauthorized, serverError, isUuid, readJsonObject } from '@/lib/http';

export const prerender = false;

const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' };

export const GET: APIRoute = async ({ params, locals }) => {
  const user = locals.user;
  if (!user) return unauthorized();

  const { id } = params;
  if (!isUuid(id)) return json({ error: 'Invalid note ID' }, 400);

  try {
    const note = await getNoteById(id, user.role === 'admin' ? undefined : user.id);
    if (!note) return json({ error: 'Note not found' }, 404);
    return json({ success: true, note }, 200, NO_STORE);
  } catch (err) {
    return serverError('notes:get', err, 'Failed to fetch note');
  }
};

export const PUT: APIRoute = async ({ params, request, locals }) => {
  const user = locals.user;
  if (!user) return unauthorized();

  const { id } = params;
  if (!isUuid(id)) return json({ error: 'Invalid note ID' }, 400);

  try {
    const body = await readJsonObject(request);
    if (!body) return json({ error: 'Invalid JSON body' }, 400);

    const parsed = parseNoteUpdate(body);
    if ('error' in parsed) return json({ error: parsed.error }, 400);

    const updated = await updateNote(id, user.role === 'admin' ? undefined : user.id, parsed.data);
    if (!updated) return json({ error: 'Note not found or unauthorized' }, 404);

    return json({ success: true, note: updated }, 200, NO_STORE);
  } catch (err) {
    return serverError('notes:update', err, 'Failed to update note');
  }
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  const user = locals.user;
  if (!user) return unauthorized();

  const { id } = params;
  if (!isUuid(id)) return json({ error: 'Invalid note ID' }, 400);

  try {
    const deleted = await deleteNote(id, user.role === 'admin' ? undefined : user.id);
    if (!deleted) return json({ error: 'Note not found or unauthorized' }, 404);
    return json({ success: true, message: 'Note deleted' });
  } catch (err) {
    return serverError('notes:delete', err, 'Failed to delete note');
  }
};
