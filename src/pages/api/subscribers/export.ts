// File: src/pages/api/subscribers/export.ts
// ============================================================
// Notesby — Subscribers CSV Export Endpoint (Authenticated)
// GET: Full CSV download of the email subscriber list, with
// spreadsheet formula-injection protection.
// ============================================================

import type { APIRoute } from 'astro';
import { db } from '@/db';
import { subscribers } from '@/db/schema';
import { desc } from 'drizzle-orm';
import { csvCell, serverError } from '@/lib/http';

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return new Response('Unauthorized', { status: 401 });

  try {
    const list = await db
      .select({
        email: subscribers.email,
        source: subscribers.source,
        createdAt: subscribers.createdAt,
      })
      .from(subscribers)
      .orderBy(desc(subscribers.createdAt));

    const rows = list.map(
      (s) => `${csvCell(s.email)},${csvCell(s.source)},${new Date(s.createdAt).toISOString()}`
    );
    const csv = ['Email,Source,Subscribed At', ...rows].join('\n') + '\n';
    const filename = `subscribers-${new Date().toISOString().split('T')[0]}.csv`;

    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return serverError('subscribers:export', err, 'Export failed');
  }
};
