import type { PAYMENT_RECEIPT_TYPES } from '@kamito/shared';

type ReceiptMime = (typeof PAYMENT_RECEIPT_TYPES)[number];

const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const startsWith = (bytes: Buffer, magic: readonly number[]): boolean => bytes.length >= magic.length && magic.every((value, index) => bytes[index] === value);

/** Image type by magic bytes (JPEG, PNG, WebP), or null for anything else; the declared Content-Type is never trusted alone. */
export function sniffReceiptMime(bytes: Buffer): ReceiptMime | null {
  if (startsWith(bytes, JPEG_MAGIC)) return 'image/jpeg';
  if (startsWith(bytes, PNG_MAGIC)) return 'image/png';
  // RIFF <4-byte size> WEBP
  if (bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export function receiptMimeMatches(bytes: Buffer, declared: string): boolean {
  return sniffReceiptMime(bytes) === declared;
}
