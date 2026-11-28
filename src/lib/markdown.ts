// File: src/lib/markdown.ts
// ============================================================
// Notesby — Safe Markdown Renderer
// Pure (browser + server) wrapper around `marked` that neutralises
// stored-XSS vectors: raw HTML is escaped and link/image URLs are
// restricted to safe protocols.
// ============================================================

import { Marked, type Tokens } from 'marked';

const SAFE_HREF = /^(?:https?:|mailto:|tel:|#|\/(?!\/)|\.{0,2}\/)/i;
const SAFE_SRC = /^(?:https?:|\/(?!\/)|\.{0,2}\/)/i;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanUrl(href: string, pattern: RegExp): string | null {
  // eslint-disable-next-line no-control-regex
  const v = (href || '').replace(/[\u0000-\u001f\u007f\s]+/g, '');
  if (!v) return null;
  return pattern.test(v) || !/^[a-z][a-z0-9+.-]*:/i.test(v) ? escapeHtml(href.trim()) : null;
}

export function createSafeMarked(): Marked {
  const instance = new Marked({ gfm: true, breaks: true });
  instance.use({
    renderer: {
      // Raw HTML in Markdown is rendered as inert text.
      html({ text }: Tokens.HTML | Tokens.Tag) {
        return escapeHtml(text);
      },
      link(this: { parser: { parseInline: (t: Tokens.Generic[]) => string } }, token: Tokens.Link) {
        const inner = this.parser.parseInline(token.tokens as Tokens.Generic[]);
        const href = cleanUrl(token.href, SAFE_HREF);
        if (!href) return inner;
        const title = token.title ? ` title="${escapeHtml(token.title)}"` : '';
        const external = /^https?:/i.test(token.href)
          ? ' target="_blank" rel="noopener noreferrer"'
          : '';
        return `<a href="${href}"${title}${external}>${inner}</a>`;
      },
      image(token: Tokens.Image) {
        const src = cleanUrl(token.href, SAFE_SRC);
        if (!src) return escapeHtml(token.text || '');
        const title = token.title ? ` title="${escapeHtml(token.title)}"` : '';
        return `<img src="${src}" alt="${escapeHtml(token.text || '')}"${title} loading="lazy" />`;
      },
    },
  });
  return instance;
}

const shared = createSafeMarked();

export function renderMarkdown(content: string): string {
  return (shared.parse(content || '', { async: false }) as string) || '';
}
