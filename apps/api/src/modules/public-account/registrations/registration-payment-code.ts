import { randomInt } from 'node:crypto';
import type { Prisma } from '@kamito/db';
import { PAYMENT_CODE_ALPHABET, PAYMENT_CODE_PREFIX, PAYMENT_CODE_RANDOM_LENGTH } from '@kamito/shared';
import { visitorError } from '../common/visitor-errors.js';

const MAX_DRAWS = 5;

/** One `randomInt` per character so no modulo bias skews the alphabet; shared with membership codes. */
export function randomCodeSuffix(): string {
  let suffix = '';
  for (let i = 0; i < PAYMENT_CODE_RANDOM_LENGTH; i += 1) suffix += PAYMENT_CODE_ALPHABET[randomInt(PAYMENT_CODE_ALPHABET.length)];
  return suffix;
}

/** Prefix (default `KMT`, setting `payment.memoPrefix`) + 6 characters. */
export function generatePaymentCode(prefix: string = PAYMENT_CODE_PREFIX): string {
  return `${prefix}${randomCodeSuffix()}`;
}

/**
 * A code no registration holds yet. Pre-checking keeps the common path free of unique-violation retries; the unique index
 * stays the backstop for a concurrent draw of the same code (about 1 in 7e8), which surfaces as a retryable error.
 */
export async function allocatePaymentCode(tx: Prisma.TransactionClient, prefix: string = PAYMENT_CODE_PREFIX): Promise<string> {
  for (let attempt = 0; attempt < MAX_DRAWS; attempt += 1) {
    const code = generatePaymentCode(prefix);
    if ((await tx.registration.count({ where: { paymentCode: code } })) === 0) return code;
  }
  throw visitorError('SERVICE_UNAVAILABLE');
}
