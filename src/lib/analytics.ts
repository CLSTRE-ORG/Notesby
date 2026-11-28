// File: src/lib/analytics.ts
// ============================================================
// Notesby — Analytics & Search Engine Verification Utilities
// Smart extraction and validation helpers for GA4 Measurement IDs,
// GTM Container IDs, and search engine ownership verification tags.
// ============================================================

/**
 * Validates whether an ID matches Google Analytics 4 (G-XXXXXXXXXX)
 * or legacy Universal Analytics (UA-XXXXXXXX-X).
 */
export function isValidGaId(id: string): boolean {
  if (!id) return false;
  const trimmed = id.trim().toUpperCase();
  return /^G-[A-Z0-9]+$/.test(trimmed) || /^UA-\d+-\d+$/.test(trimmed);
}

/**
 * Validates whether an ID matches Google Tag Manager (GTM-XXXXXXX).
 */
export function isValidGtmId(id: string): boolean {
  if (!id) return false;
  const trimmed = id.trim().toUpperCase();
  return /^GTM-[A-Z0-9]+$/.test(trimmed);
}

/**
 * Extracts a clean Google Analytics Measurement ID from raw input or pasted script snippet.
 */
export function extractMeasurementId(input: string): string {
  if (!input || typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';

  const ga4Match = trimmed.match(/\bG-[A-Za-z0-9]+\b/i);
  if (ga4Match) {
    return ga4Match[0].toUpperCase();
  }

  const uaMatch = trimmed.match(/\bUA-\d+-\d+\b/i);
  if (uaMatch) {
    return uaMatch[0].toUpperCase();
  }

  if (/^[A-Za-z0-9]{8,15}$/.test(trimmed)) {
    return `G-${trimmed.toUpperCase()}`;
  }

  return trimmed;
}

/**
 * Extracts a clean Google Tag Manager Container ID from raw input or pasted GTM snippet.
 */
export function extractGtmId(input: string): string {
  if (!input || typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';

  const gtmMatch = trimmed.match(/\bGTM-[A-Za-z0-9]+\b/i);
  if (gtmMatch) {
    return gtmMatch[0].toUpperCase();
  }

  if (/^[A-Za-z0-9]{5,10}$/.test(trimmed)) {
    return `GTM-${trimmed.toUpperCase()}`;
  }

  return trimmed;
}

/**
 * Normalizes and validates a GA ID, returning '' when empty or malformed.
 */
export function sanitizeGaId(input: string): string {
  const id = extractMeasurementId(input);
  return isValidGaId(id) ? id : '';
}

/**
 * Normalizes and validates a GTM container ID, returning '' when empty or malformed.
 */
export function sanitizeGtmId(input: string): string {
  const id = extractGtmId(input);
  return isValidGtmId(id) ? id : '';
}

/**
 * Extracts the verification content token whether the user pastes:
 * - A bare token: `abc123XYZ`
 * - A full HTML meta tag: `<meta name="google-site-verification" content="abc123XYZ" />`
 * - A TXT prefix string: `google-site-verification=abc123XYZ` or `yandex-verification: abc123`
 */
export function extractVerificationToken(input: string): string {
  if (!input || typeof input !== 'string') return '';
  let trimmed = input.trim();
  if (!trimmed) return '';

  // Extract content="..." from a pasted <meta ... content="..." /> tag
  const metaContentMatch = trimmed.match(/content\s*=\s*["']([^"']+)["']/i);
  if (metaContentMatch?.[1]) {
    trimmed = metaContentMatch[1].trim();
  }

  // Strip common prefix forms copied from DNS/TXT screens
  trimmed = trimmed
    .replace(/^google-site-verification=/i, '')
    .replace(/^pinterest-site-verification=/i, '')
    .replace(/^yandex-verification:\s*/i, '')
    .trim();

  // Strip any stray quotes or angle brackets
  return trimmed.replace(/[<>"']/g, '').trim();
}
