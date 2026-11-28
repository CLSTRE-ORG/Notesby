// File: src/pages/robots.txt.ts
// ============================================================
// Notesby — Dynamic robots.txt Endpoint
// Serves the publisher-configured robots.txt from PostgreSQL (or a clean
// domain-aware default). Non-production hosts (staging, *.run.app, previews)
// ALWAYS get a blanket Disallow that no stored value can override.
// ============================================================

import type { APIRoute } from 'astro';
import { getSiteSettings } from '@/lib/settings';
import { isIndexableRequest } from '@/lib/indexing';

export const prerender = false;

const BLOCK_ALL = 'User-agent: *\nDisallow: /\n';

export const GET: APIRoute = async ({ request }) => {
  let body = BLOCK_ALL; // fail closed if settings cannot be read
  try {
    const settings = await getSiteSettings();
    if (isIndexableRequest(request, settings.domain)) {
      body = `${settings.resolvedRobotsTxt.replace(/\r\n/g, '\n').trim()}\n`;
    }
  } catch (err) {
    console.error('[robots.txt] Failed to resolve settings, serving blanket Disallow:', err);
  }

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
