// File: src/pages/api/notes/[id]/publish.ts
// ============================================================
// Notesby — Note Publication Toggle API Route
// POST: Toggles note state between 'published' and 'draft'
// ============================================================

import type { APIRoute } from 'astro';
import { togglePublishNote } from '@/lib/notes';
import { json, unauthorized, serverError, isUuid, readJsonObject } from '@/lib/http';

export const prerender = false;

export const POST: APIRoute = async ({ params, request, locals }) => {
  const user = locals.user;
  if (!user) return unauthorized();

  const { id } = params;
  if (!isUuid(id)) return json({ error: 'Invalid note ID' }, 400);

  try {
    // Body is optional
    const body = await readJsonObject(request);
    const action =
      body?.action === 'publish' || body?.action === 'unpublish' ? body.action : undefined;

    const note = await togglePublishNote(id, user.role === 'admin' ? undefined : user.id, action);
    if (!note) return json({ error: 'Note not found or unauthorized' }, 404);

    return json({
      success: true,
      status: note.status,
      hasUnpublishedChanges: note.hasUnpublishedChanges,
      publishedAt: note.publishedAt,
      note,
    });
  } catch (err) {
    return serverError('notes:publish', err, 'Failed to toggle publish status');
  }
};
