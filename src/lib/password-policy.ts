// File: src/lib/password-policy.ts
// ============================================================
// Notesby — Password Policy
// Single source of truth for password rules. Pure (no Node/DB imports)
// so the API, setup wizard, and CLI scripts all enforce the same limits.
// ============================================================

export const MIN_PASSWORD_LENGTH = 12;
/** bcrypt only uses the first 72 bytes; cap input so oversized payloads can't burn CPU. */
export const MAX_PASSWORD_LENGTH = 128;

export function validatePassword(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password must be at most ${MAX_PASSWORD_LENGTH} characters long.`;
  }
  return null;
}
