// File: src/pages/manifest.webmanifest.ts
// ============================================================
// Notesby — Dynamic Web App Manifest (PWA)
// Dynamically generated manifest based on active sovereign site settings.
// ============================================================

import type { APIRoute } from 'astro';
import { getSiteSettings } from '@/lib/settings';

export const prerender = false;

const getIconMimeType = (url: string): string => {
  const lower = url.toLowerCase();
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.ico')) return 'image/x-icon';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'image/png';
};

export const GET: APIRoute = async () => {
  const settings = await getSiteSettings();
  const faviconMime = getIconMimeType(settings.favicon);
  const touchIconMime = getIconMimeType(settings.appleTouchIcon);

  const manifest = {
    name: settings.siteTitle,
    short_name: settings.siteTitle,
    description: settings.description,
    start_url: '/',
    display: 'standalone',
    background_color: '#fbfbfa',
    theme_color: '#075aaa',
    icons: [
      {
        src: settings.favicon,
        sizes: 'any',
        type: faviconMime,
      },
      {
        src: settings.appleTouchIcon,
        sizes: '192x192',
        type: touchIconMime,
      },
      {
        src: settings.appleTouchIcon,
        sizes: '512x512',
        type: touchIconMime,
      },
    ],
  };

  return new Response(JSON.stringify(manifest, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
