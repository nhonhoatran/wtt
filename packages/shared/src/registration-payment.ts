import type { RegistrationStatusName } from './public-account-views.js';

/** Payment vocabulary shared by API, worker, client and admin. Money is whole VND (no minor units). */

export type RegistrationPaymentState = 'AWAITING' | 'PAID' | 'REFUND_NEEDED' | 'REFUNDED' | 'UNPAID';
export type RegistrationCancelReasonName = 'REGISTRANT' | 'PAYMENT_EXPIRED';

/** Admin inbox filter values (`filter[payment]`). */
export const PAYMENT_FILTER_VALUES = ['AWAITING', 'PAID', 'REFUND_NEEDED'] as const;

export const PAYMENT_CODE_PREFIX = 'KMT';
/** No 0/1/I/L/O/U: a code read aloud or typed from a bank statement stays unambiguous. */
export const PAYMENT_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const PAYMENT_CODE_RANDOM_LENGTH = 6;

export const ENTRY_FEE_MAX_VND = 50_000_000;
export const PAYMENT_DEADLINE_HOURS = { min: 1, max: 336, default: 48 } as const;

export const PAYMENT_RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const PAYMENT_RECEIPT_MAX_BYTES = 1_048_576;
export const PAYMENT_RECEIPT_RETENTION_DAYS = 30;

/** Worker job that auto-cancels unpaid registrations past their deadline. */
export const REGISTRATION_PAYMENT_EXPIRY_JOB = 'registration-payment-expiry';

/**
 * Derived, never stored (a flag could drift): null = free registration.
 * A paid REJECTED/CANCELLED registration needs a refund until `refundedAt` is set.
 */
export function registrationPaymentState(row: {
  feeVnd: number;
  status: RegistrationStatusName;
  paidAt: Date | string | null;
  refundedAt: Date | string | null;
}): RegistrationPaymentState | null {
  if (row.feeVnd === 0) return null;
  if (row.paidAt === null) return row.status === 'PENDING' ? 'AWAITING' : 'UNPAID';
  if (row.status === 'REJECTED' || row.status === 'CANCELLED') return row.refundedAt === null ? 'REFUND_NEEDED' : 'REFUNDED';
  return 'PAID';
}

const CODE_BODY = new RegExp(`^[${PAYMENT_CODE_ALPHABET}]{${PAYMENT_CODE_RANDOM_LENGTH}}$`);

const STORED_CODE = new RegExp(`^[A-Z0-9]{2,6}[${PAYMENT_CODE_ALPHABET}]{${PAYMENT_CODE_RANDOM_LENGTH}}$`);

/** ' kmt 7f3k-9q ' and '7F3K9Q' both give 'KMT7F3K9Q' (current prefix, default KMT); anything that cannot be a code gives null. */
export function normalizePaymentCode(input: string, prefix: string = PAYMENT_CODE_PREFIX): string | null {
  const compact = input.replace(/[\s-]+/g, '').toUpperCase();
  const body = compact.startsWith(prefix) && compact.length === prefix.length + PAYMENT_CODE_RANDOM_LENGTH ? compact.slice(prefix.length) : compact;
  return CODE_BODY.test(body) ? `${prefix}${body}` : null;
}

/** A full code of any earlier prefix, as typed: search keeps finding codes issued before the prefix setting changed. */
export function normalizeStoredPaymentCode(input: string): string | null {
  const compact = input.replace(/[\s-]+/g, '').toUpperCase();
  return STORED_CODE.test(compact) ? compact : null;
}

/** '150.000 đ' (vi) or '150,000 VND' (en). Grouping is manual so server and browser ICU data never disagree. */
export function formatVnd(amount: number, locale: 'vi' | 'en'): string {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError('amount must be a non-negative integer');
  const separator = locale === 'vi' ? '.' : ',';
  const grouped = String(amount).replace(/\B(?=(\d{3})+$)/g, separator);
  // No-break space: the unit never wraps away from the amount.
  return locale === 'vi' ? `${grouped}\u00a0đ` : `${grouped}\u00a0VND`;
}

/** First transfer code of the given prefix inside free text (a pasted bank-statement line), or null. A code glued to more letters or digits is not a code (it may be a longer membership code). */
export function paymentCodeInText(text: string, prefix: string = PAYMENT_CODE_PREFIX): string | null {
  const match = new RegExp(`${prefix}[${PAYMENT_CODE_ALPHABET}]{${PAYMENT_CODE_RANDOM_LENGTH}}(?![A-Za-z0-9])`, 'i').exec(text);
  return match ? match[0].toUpperCase() : null;
}
