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

/** A bare 12-digit run outside lowercase hex strings and complete UUID tokens, for privacy assertions. */
// A UUID can end in twelve decimal digits; exclude only a complete, delimited UUID.
export const CCCD_LEAK_PATTERN = /(?<![0-9a-f])(?!(?<=(?<![0-9A-Za-z])[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-)\d{12}(?![0-9A-Za-z]))\d{12}(?![0-9a-f])/;

/** Real numbers start with a province code 001 to 096 and are never one repeated digit; the template's sample row (000000000000) fails this. */
export function isPlausibleCccd(digits: string): boolean {
  return !digits.startsWith('000') && !/^(\d)\1{11}$/.test(digits);
}
export const CCCD_SAMPLE_MESSAGE = 'Số CCCD không hợp lệ (dòng mẫu hoặc số giả), hãy xóa hoặc sửa';
