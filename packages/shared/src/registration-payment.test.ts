import { describe, expect, it } from 'vitest';
import { formatVnd, normalizePaymentCode, registrationPaymentState } from './registration-payment.js';

const paid = new Date('2026-12-01T10:00:00Z');
const base = { feeVnd: 150000, paidAt: null, refundedAt: null };

describe('registrationPaymentState', () => {
  it.each([
    ['free pending', { feeVnd: 0, status: 'PENDING', paidAt: null, refundedAt: null }, null],
    ['free approved', { feeVnd: 0, status: 'APPROVED', paidAt: null, refundedAt: null }, null],
    ['pending unpaid', { ...base, status: 'PENDING' }, 'AWAITING'],
    ['pending paid', { ...base, status: 'PENDING', paidAt: paid }, 'PAID'],
    ['approved paid', { ...base, status: 'APPROVED', paidAt: paid.toISOString() }, 'PAID'],
    ['rejected paid', { ...base, status: 'REJECTED', paidAt: paid }, 'REFUND_NEEDED'],
    ['cancelled paid', { ...base, status: 'CANCELLED', paidAt: paid }, 'REFUND_NEEDED'],
    ['rejected paid refunded', { ...base, status: 'REJECTED', paidAt: paid, refundedAt: paid }, 'REFUNDED'],
    ['cancelled paid refunded', { ...base, status: 'CANCELLED', paidAt: paid, refundedAt: paid.toISOString() }, 'REFUNDED'],
    ['rejected unpaid', { ...base, status: 'REJECTED' }, 'UNPAID'],
    ['cancelled unpaid', { ...base, status: 'CANCELLED' }, 'UNPAID'],
    ['approved unpaid', { ...base, status: 'APPROVED' }, 'UNPAID'],
  ] as const)('%s', (_label, row, expected) => {
    expect(registrationPaymentState(row)).toBe(expected);
  });
});

describe('normalizePaymentCode', () => {
  it.each([
    [' kmt 7f3k-9q ', 'KMT7F3K9Q'],
    ['7F3K9Q', 'KMT7F3K9Q'],
    ['KMT7F3K9Q', 'KMT7F3K9Q'],
    ['kmt-7f3k9q', 'KMT7F3K9Q'],
  ])('accepts %j', (input, expected) => expect(normalizePaymentCode(input)).toBe(expected));

  it.each([
    ['', 'empty'],
    ['7F3K9', 'short'],
    ['KMT7F3K9', 'short with prefix'],
    ['7F3K90', 'has zero'],
    ['7F3KIQ', 'has I'],
    ['XYZ7F3K9Q', 'wrong prefix'],
    ['7F3K9Q7', 'long'],
    ['7F3K9É', 'non ascii'],
  ])('rejects %j (%s)', (input) => expect(normalizePaymentCode(input)).toBeNull());
});

describe('formatVnd', () => {
  it('formats Vietnamese and English', () => {
    // A no-break space (U+00A0) keeps the unit on the same line as the amount.
    expect(formatVnd(150000, 'vi')).toBe('150.000\u00a0đ');
    expect(formatVnd(150000, 'en')).toBe('150,000\u00a0VND');
    expect(formatVnd(0, 'vi')).toBe('0\u00a0đ');
    expect(formatVnd(50_000_000, 'en')).toBe('50,000,000\u00a0VND');
    expect(formatVnd(999, 'vi')).toBe('999\u00a0đ');
  });

  it('rejects non-integer and negative amounts', () => {
    expect(() => formatVnd(1.5, 'vi')).toThrow(RangeError);
    expect(() => formatVnd(-1, 'en')).toThrow(RangeError);
  });
});
