// File: src/pages/sitemap-index.xml.ts
// ============================================================
// Notesby — Legacy Sitemap Alias
// The previous build-time sitemap lived at /sitemap-index.xml. Search Console and custom
// robots.txt files may still reference it, so it serves the same dynamic sitemap.
// ============================================================

import type { APIRoute } from 'astro';
import { GET as sitemap } from '@/pages/sitemap.xml';

export const prerender = false;

export const GET: APIRoute = (context) => sitemap(context);
