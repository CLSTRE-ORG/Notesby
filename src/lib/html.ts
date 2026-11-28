// File: src/lib/html.ts
// ============================================================
// Notesby — HTML helpers
// Pure (browser + server) escaping used wherever text is placed in HTML.
// ============================================================

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
