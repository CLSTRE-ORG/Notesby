// File: src/pages/rss.xml.ts
// ============================================================
// Notesby — RSS Feed Endpoint
// Generates automated RSS syndication feed for published notes.
// ============================================================

import rss from '@astrojs/rss';
import { getAllFeedNotes } from '@/lib/notes';
import { getSiteSettings } from '@/lib/settings';
import { ROUTES } from '@/links';

export const prerender = false;

export async function GET(context: { site?: URL }) {
  const [sortedNotes, settings] = await Promise.all([getAllFeedNotes(), getSiteSettings()]);

  return rss({
    title: settings.siteTitle,
    description: settings.description,
    site: settings.domain || context.site || 'http://localhost:4330',
    items: sortedNotes.map((note) => ({
      title: note.title,
      pubDate: new Date(note.pubDate),
      description: note.description,
      link: ROUTES.NOTE(note.slug),
    })),
    customData: `<language>en-us</language>`,
  });
}
