// File: src/pages/sitemap.xml.ts
// ============================================================
// Notesby — Dynamic Sitemap
// Built per request from the live database, so it always reflects published notes and the
// real domain (a build-time sitemap bakes in the wrong host and cannot see DB content).
// Non-production hosts get a 404: staging must never advertise URLs to crawlers.
// ============================================================

import type { APIRoute } from 'astro';
import { getAllFeedNotes } from '@/lib/notes';
import { getSiteSettings } from '@/lib/settings';
import { isIndexableRequest } from '@/lib/indexing';
import { ROUTES } from '@/links';

export const prerender = false;

const xmlEscape = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

export const GET: APIRoute = async ({ request }) => {
  const notFound = new Response('Not Found', {
    status: 404,
    headers: { 'Cache-Control': 'no-store' },
  });
  try {
    const settings = await getSiteSettings();
    if (!isIndexableRequest(request, settings.domain)) return notFound;

    const base = settings.domain.replace(/\/+$/, '');
    const entries: { loc: string; lastmod?: string }[] = [
      { loc: `${base}${ROUTES.HOME}` },
      { loc: `${base}${ROUTES.ABOUT}` },
      { loc: `${base}${ROUTES.PRIVACY}` },
      { loc: `${base}${ROUTES.TERMS}` },
      { loc: `${base}${ROUTES.AI_POLICY}` },
    ];

    for (const note of await getAllFeedNotes()) {
      const date = new Date(note.pubDate);
      entries.push({
        loc: `${base}${ROUTES.NOTE(note.slug)}`,
        lastmod: Number.isNaN(date.getTime()) ? undefined : date.toISOString(),
      });
    }

    const body =
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      entries
        .map(
          (e) =>
            `  <url><loc>${xmlEscape(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}</url>`
        )
        .join('\n') +
      '\n</urlset>\n';

    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch (err) {
    console.error('[sitemap] Failed to build sitemap:', err);
    return new Response('Service temporarily unavailable', {
      status: 503,
      headers: { 'Retry-After': '300' },
    });
  }
};
