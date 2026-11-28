// File: src/lib/password-policy.ts
// ============================================================
// Notesby — Password Policy
// Single source of truth for password rules. Pure (no Node/DB imports)
// so the API, setup wizard, and CLI scripts all enforce the same limits.
// ============================================================

export const MIN_PASSWORD_LENGTH = 12;
/**
 * bcrypt only uses the first 72 BYTES of a password and silently ignores the rest, so a longer
 * passphrase would give a false sense of security. The limit is measured in bytes, not characters,
 * because multi-byte characters (accents, emoji) count more than one.
 */
export const MAX_PASSWORD_BYTES = 72;

const byteLength = (value: string) => new TextEncoder().encode(value).length;

export function validatePassword(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  }
  if (byteLength(password) > MAX_PASSWORD_BYTES) {
    return `Password must be at most ${MAX_PASSWORD_BYTES} bytes long (about ${MAX_PASSWORD_BYTES} plain characters).`;
  }
  return null;
}
