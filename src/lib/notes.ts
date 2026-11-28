// File: src/lib/notes.ts
// ============================================================
// Notesby — Note Repository & Publishing Utilities
// Type-safe queries, slug generation, reading time calculation,
// and publishing helpers for Notesby Studio.
// ============================================================

import { eq, desc, and } from 'drizzle-orm';
import readingTime from 'reading-time';
import type { Renderer, Tokens } from 'marked';
import { createSafeMarked } from '@/lib/markdown';
import { isUuid, isSafeUrl } from '@/lib/http';
import { getCollection } from 'astro:content';
import { db } from '@/db';
import { notes, type Note, type NewNote } from '@/db/schema';

export interface NoteCardItem {
  id: string;
  slug: string;
  title: string;
  subtitle?: string | null;
  description: string;
  pubDate: Date | string;
  category: string;
  tags?: string[];
  readingTime: string;
  coverImage?: string | null;
}

export interface NoteHeading {
  depth: number;
  slug: string;
  text: string;
}

/**
 * Generate a clean, URL-safe slug from a title string
 */
export function generateSlug(title: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return base || `note-${Date.now().toString(36)}`;
}

/**
 * Calculate estimated reading time string from Markdown/prose content
 */
export function estimateReadingTime(content: string): string {
  if (!content || !content.trim()) return '1 min read';
  const stats = readingTime(content);
  return stats.text || '1 min read';
}

/**
 * Strips Markdown syntax to return clean, human-readable plain text for excerpts/cards.
 * Properly converts Markdown links [label](url) to just label, removes images, code fences,
 * HTML tags, and styling markers so URLs never leak into plain text teasers.
 */
export function stripMarkdownToPlainText(text: string): string {
  if (!text) return '';
  return (
    text
      // Remove fenced code blocks
      .replace(/```[\s\S]*?```/g, '')
      // Inline code: `code` -> code
      .replace(/`([^`]+)`/g, '$1')
      // Remove image embeds: ![alt](url) -> ''
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      // Markdown links: [label](url) -> label
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      // Remove HTML tags: <tag> -> ''
      .replace(/<[^>]*>/g, '')
      // Remove markdown headers, blockquotes, list markers at start of lines
      .replace(/^([#>\s*-]|\d+\.)+\s+/gm, '')
      // Remove bold, italic, strikethrough delimiters
      .replace(/[*_~]/g, '')
      // Collapse multiple whitespace/newlines into a single space
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/**
 * Parse Markdown string into safe HTML with automatic slugged headings for TOC
 */
export function parseMarkdown(content: string): { html: string; headings: NoteHeading[] } {
  const headings: NoteHeading[] = [];
  const usedSlugs = new Map<string, number>();

  const allocateSlug = (rawText: string, preferredSlug?: string): string => {
    const base = preferredSlug || generateSlug(rawText);
    const count = usedSlugs.get(base) || 0;
    usedSlugs.set(base, count + 1);
    return count === 0 ? base : `${base}-${count + 1}`;
  };

  const md = createSafeMarked();
  md.use({
    renderer: {
      heading(this: Renderer, token: Tokens.Heading) {
        const text = this.parser.parseInline(token.tokens);
        const depth = token.depth;
        const rawText = text.replace(/<[^>]*>/g, '').trim();
        const slug = allocateSlug(rawText);
        headings.push({ depth, slug, text: rawText });
        return `<h${depth} id="${slug}">${text}</h${depth}>\n`;
      },
    },
  });

  let html = (md.parse(content || '', { async: false }) as string) || '';

  // Ensure any existing raw HTML headings without IDs receive unique slugs and are tracked for TOC
  const headingRegex = /<h([1-6])([^>]*)>(.*?)<\/h\1>/gi;
  html = html.replace(headingRegex, (match, depthStr, attrs, text) => {
    const depth = parseInt(depthStr, 10);
    const rawText = text.replace(/<[^>]*>/g, '').trim();
    if (!rawText) return match;

    const idMatch = attrs.match(/id="([^"]+)"/);
    if (idMatch && headings.some((h) => h.slug === idMatch[1])) {
      return match;
    }

    const slug = allocateSlug(rawText, idMatch ? idMatch[1] : undefined);
    headings.push({ depth, slug, text: rawText });

    if (!attrs.includes('id=')) {
      return `<h${depth} id="${slug}"${attrs}>${text}</h${depth}>`;
    }
    return match;
  });

  return { html, headings };
}

/**
 * List all notes authored by a given user
 */
export async function listNotesByAuthor(authorId: string): Promise<Note[]> {
  return db.select().from(notes).where(eq(notes.authorId, authorId)).orderBy(desc(notes.updatedAt));
}

/**
 * List notes visible to a portal user: admins see every note in the publication
 * so no published note can ever appear on the live site without appearing in the portal.
 */
export async function listNotesForUser(userId: string, role?: string): Promise<Note[]> {
  if (role === 'admin') {
    return db.select().from(notes).orderBy(desc(notes.updatedAt));
  }
  return listNotesByAuthor(userId);
}

/**
 * List all published notes for public readership
 */
export async function listPublishedNotes(): Promise<Note[]> {
  try {
    return await db
      .select()
      .from(notes)
      .where(eq(notes.status, 'published'))
      .orderBy(desc(notes.publishedAt), desc(notes.createdAt));
  } catch (err) {
    console.warn('[Notesby] Could not query published notes from database:', err);
    return [];
  }
}

/**
 * Retrieve unified feed notes combining PostgreSQL published writings & sample content
 */
export async function getAllFeedNotes(): Promise<NoteCardItem[]> {
  const dbNotes = await listPublishedNotes();
  const dbFeedNotes: NoteCardItem[] = dbNotes.map((n) => {
    // Read from published snapshot so working drafts remain private
    const title = n.publishedTitle || n.title;
    const subtitle =
      n.publishedSubtitle !== null && n.publishedSubtitle !== undefined
        ? n.publishedSubtitle
        : n.subtitle;
    const content =
      n.publishedContent !== null && n.publishedContent !== undefined
        ? n.publishedContent
        : n.content;
    const category = n.publishedCategory || n.category || 'Essays';
    const coverImage =
      n.publishedCoverImage !== null && n.publishedCoverImage !== undefined
        ? n.publishedCoverImage
        : n.coverImage;

    let description = n.excerpt ? stripMarkdownToPlainText(n.excerpt) : '';
    if (!description && content) {
      const clean = stripMarkdownToPlainText(content);
      description = clean.slice(0, 160) + (clean.length > 160 ? '...' : '');
    }
    return {
      id: n.id,
      slug: n.slug,
      title,
      subtitle,
      description: description || 'No summary provided.',
      pubDate: n.publishedAt || n.createdAt,
      category,
      tags: n.tags || [],
      readingTime: n.readingTime || '1 min read',
      coverImage,
    };
  });

  let mdxFeedNotes: NoteCardItem[] = [];
  try {
    const mdxNotes = await getCollection('notes', ({ data }) => !data.draft);
    mdxFeedNotes = mdxNotes.map((entry) => ({
      id: entry.id,
      slug: entry.id.replace(/\.(md|mdx)$/, ''),
      title: entry.data.title,
      subtitle: entry.data.subtitle,
      description: entry.data.description,
      pubDate: entry.data.pubDate,
      category: entry.data.category || 'Essays',
      tags: entry.data.tags || [],
      readingTime: '5 min read',
      coverImage: entry.data.coverImage,
    }));
  } catch {
    // Continue if collections are empty or unavailable
  }

  // Deduplicate by slug (PostgreSQL sovereign drafts override sample mdx)
  const map = new Map<string, NoteCardItem>();
  for (const item of mdxFeedNotes) {
    map.set(item.slug, item);
  }
  for (const item of dbFeedNotes) {
    map.set(item.slug, item);
  }

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime()
  );
}

/**
 * Get a single note by ID
 */
export async function getNoteById(id: string, authorId?: string): Promise<Note | null> {
  if (!isUuid(id)) return null;
  const conditions = authorId
    ? and(eq(notes.id, id), eq(notes.authorId, authorId))
    : eq(notes.id, id);

  const [result] = await db.select().from(notes).where(conditions).limit(1);
  return result || null;
}

/**
 * Get a single note by Slug
 */
export async function getNoteBySlug(slug: string): Promise<Note | null> {
  const [result] = await db.select().from(notes).where(eq(notes.slug, slug)).limit(1);
  return result || null;
}

/**
 * Create a new blank or titled draft note
 */
export async function createNoteDraft(authorId: string, initialTitle?: string): Promise<Note> {
  const title =
    (typeof initialTitle === 'string' ? initialTitle : '').trim().slice(0, 255) || 'Untitled Note';
  const baseSlug = generateSlug(title).slice(0, 200);

  // The UNIQUE constraint is the source of truth; retry on collision so
  // concurrent creations can never fail with a raw database error.
  for (let attempt = 0; attempt < 8; attempt++) {
    const finalSlug =
      attempt === 0
        ? baseSlug
        : attempt < 6
          ? `${baseSlug}-${attempt}`
          : `${baseSlug}-${Math.random().toString(36).slice(2, 8)}`;
    try {
      const [newNote] = await db
        .insert(notes)
        .values({
          title,
          slug: finalSlug,
          authorId,
          category: 'Essays',
          status: 'draft',
          content: '',
          excerpt: '',
          readingTime: '1 min read',
        })
        .returning();
      return newNote;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
  throw new Error('Could not allocate a unique slug');
}

function isUniqueViolation(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as { code?: string }).code === '23505');
}

export type NoteUpdateInput = Partial<{
  title: string;
  subtitle: string;
  category: string;
  content: string;
  excerpt: string;
  tags: string[];
  coverImage: string | null;
}>;

/**
 * Validate & normalise an untrusted note update payload.
 * Returns an error string when any field has the wrong type or exceeds limits.
 */
export function parseNoteUpdate(
  body: Record<string, unknown>
): { data: NoteUpdateInput } | { error: string } {
  const data: NoteUpdateInput = {};
  const str = (key: string, max: number): string | null | undefined => {
    const v = body[key];
    if (v === undefined) return undefined;
    if (typeof v !== 'string') return null;
    return v.length > max ? null : v;
  };

  for (const [key, max] of [
    ['title', 255],
    ['subtitle', 2000],
    ['category', 50],
    ['content', 1_000_000],
    ['excerpt', 2000],
  ] as const) {
    const v = str(key, max);
    if (v === null) return { error: `Invalid "${key}" (must be text, max ${max} characters).` };
    if (v !== undefined) data[key] = v;
  }

  if (body.tags !== undefined) {
    if (
      !Array.isArray(body.tags) ||
      body.tags.length > 30 ||
      body.tags.some((t) => typeof t !== 'string' || t.length > 50)
    ) {
      return { error: 'Invalid "tags" (max 30 tags, 50 characters each).' };
    }
    data.tags = (body.tags as string[]).map((t) => t.trim()).filter(Boolean);
  }

  if (body.coverImage !== undefined) {
    if (body.coverImage === null || body.coverImage === '') {
      data.coverImage = null;
    } else if (typeof body.coverImage === 'string' && isSafeUrl(body.coverImage, true)) {
      data.coverImage = body.coverImage.trim();
    } else {
      return { error: 'Invalid "coverImage" URL.' };
    }
  }

  return { data };
}

/**
 * Update an existing note (used by debounced auto-save & edit forms).
 * Pass authorId as undefined for admin-level updates across all publication notes.
 */
export async function updateNote(
  id: string,
  authorId: string | undefined,
  data: NoteUpdateInput
): Promise<Note | null> {
  const existing = await getNoteById(id, authorId);
  if (!existing) return null;

  const updatePayload: Partial<NewNote> = {
    updatedAt: new Date(),
  };

  // If the note is already published, any edits are marked as unpublished changes
  if (existing.status === 'published') {
    updatePayload.hasUnpublishedChanges = true;
  }

  if (data.title !== undefined) {
    const trimmedTitle = data.title.trim().slice(0, 255) || 'Untitled Note';
    updatePayload.title = trimmedTitle;

    // If the slug is still the default 'untitled-note' or if in draft state, update slug cleanly
    if (
      trimmedTitle !== 'Untitled Note' &&
      (existing.slug.startsWith('untitled-note') || existing.status === 'draft')
    ) {
      const baseSlug = generateSlug(trimmedTitle).slice(0, 200);
      let candidateSlug = baseSlug;
      let counter = 1;
      // Bounded: a runaway loop must never hang an auto-save request
      while (counter < 50) {
        const conflict = await getNoteBySlug(candidateSlug);
        if (!conflict || conflict.id === id) break;
        candidateSlug = `${baseSlug}-${counter}`;
        counter++;
      }
      if (counter >= 50) candidateSlug = `${baseSlug}-${Date.now().toString(36)}`;
      updatePayload.slug = candidateSlug;
    }
  }
  if (data.subtitle !== undefined) {
    updatePayload.subtitle = data.subtitle;
  }
  if (data.category !== undefined) {
    updatePayload.category = data.category;
  }
  if (data.content !== undefined) {
    updatePayload.content = data.content;
    updatePayload.readingTime = estimateReadingTime(data.content);
  }
  if (data.excerpt !== undefined) {
    updatePayload.excerpt = data.excerpt;
  }
  if (data.tags !== undefined) {
    updatePayload.tags = data.tags;
  }
  if (data.coverImage !== undefined) {
    updatePayload.coverImage = data.coverImage;
  }

  const whereClause = authorId
    ? and(eq(notes.id, id), eq(notes.authorId, authorId))
    : eq(notes.id, id);

  try {
    const [updated] = await db.update(notes).set(updatePayload).where(whereClause).returning();
    return updated || null;
  } catch (err) {
    // Slug raced with a concurrent save: keep the existing slug and retry once.
    if (!isUniqueViolation(err) || !updatePayload.slug) throw err;
    delete updatePayload.slug;
    const [updated] = await db.update(notes).set(updatePayload).where(whereClause).returning();
    return updated || null;
  }
}

/**
 * Publish a note or publish pending draft updates to a live note
 */
export async function publishNote(id: string, authorId?: string): Promise<Note | null> {
  const existing = await getNoteById(id, authorId);
  if (!existing) return null;

  const whereClause = authorId
    ? and(eq(notes.id, id), eq(notes.authorId, authorId))
    : eq(notes.id, id);

  const [updated] = await db
    .update(notes)
    .set({
      status: 'published',
      publishedTitle: existing.title,
      publishedSubtitle: existing.subtitle,
      publishedContent: existing.content,
      publishedCategory: existing.category,
      publishedCoverImage: existing.coverImage,
      hasUnpublishedChanges: false,
      publishedAt: existing.publishedAt || new Date(),
      updatedAt: new Date(),
    })
    .where(whereClause)
    .returning();

  return updated || null;
}

/**
 * Unpublish a note (revert back to draft)
 */
export async function unpublishNote(id: string, authorId?: string): Promise<Note | null> {
  const existing = await getNoteById(id, authorId);
  if (!existing) return null;

  const whereClause = authorId
    ? and(eq(notes.id, id), eq(notes.authorId, authorId))
    : eq(notes.id, id);

  const [updated] = await db
    .update(notes)
    .set({
      status: 'draft',
      hasUnpublishedChanges: false,
      updatedAt: new Date(),
    })
    .where(whereClause)
    .returning();

  return updated || null;
}

/**
 * Toggle published status of a note (supports explicit action 'publish' | 'unpublish')
 */
export async function togglePublishNote(
  id: string,
  authorId?: string,
  action?: 'publish' | 'unpublish'
): Promise<Note | null> {
  const existing = await getNoteById(id, authorId);
  if (!existing) return null;

  if (action === 'publish') {
    return publishNote(id, authorId);
  }
  if (action === 'unpublish') {
    return unpublishNote(id, authorId);
  }

  // If already published and has unpublished changes, publishing copies the changes
  if (existing.status === 'published' && existing.hasUnpublishedChanges) {
    return publishNote(id, authorId);
  }

  // Otherwise toggle between draft and published
  if (existing.status === 'published') {
    return unpublishNote(id, authorId);
  } else {
    return publishNote(id, authorId);
  }
}

/**
 * Delete a note
 */
export async function deleteNote(id: string, authorId?: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const whereClause = authorId
    ? and(eq(notes.id, id), eq(notes.authorId, authorId))
    : eq(notes.id, id);
  const result = await db.delete(notes).where(whereClause).returning();

  return result.length > 0;
}
