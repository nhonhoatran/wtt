/** U+2022 x8: the fixed-width prefix of every displayed (masked) national ID. */
export const CCCD_MASK_BULLETS = '\u2022'.repeat(8);

/**
 * Digits of a 12-digit national ID (CCCD / personal identification number) after stripping spaces, dots and dashes.
 * Returns null for anything else (9-digit CMND is no longer valid since 2025-01-01).
 */
export function normalizeCccd(input: string | null | undefined): string | null {
  if (typeof input !== 'string') return null;
  const stripped = input.replace(/[\s.\-]/g, '');
  return /^\d{12}$/.test(stripped) ? stripped : null;
}

/** `••••••••1234`; the only form shown outside the audited reveal action. */
export function maskCccd(last4: string): string {
  return `${CCCD_MASK_BULLETS}${last4}`;
}

/** Any 12-digit run, used by tests/guards that assert no raw national ID leaked into a payload. */
export const CCCD_LEAK_PATTERN = /\d{12}/;
