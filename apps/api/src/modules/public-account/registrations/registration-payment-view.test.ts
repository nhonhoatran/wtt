import { describe, expect, it } from 'vitest';
import { buildVietQrPayload } from '@kamito/shared';
import { buildPaymentView, type PaymentRow, type PaymentViewContext } from './registration-payment-view.js';

const BANK = { bin: '970436', bankName: 'Vietcombank', accountNumber: '0011001234567', accountName: 'NGUYEN VAN TEST' };
const ctx = (over: Partial<PaymentViewContext> = {}): PaymentViewContext => ({ bank: BANK, receiptsEnabled: true, ...over });
const row = (over: Partial<PaymentRow> = {}): PaymentRow => ({
  feeVnd: 150_000,
  status: 'PENDING',
  paymentCode: 'KMT7F3K9Q',
  paymentDueAt: new Date('2026-12-05T10:00:00Z'),
  paidAt: null,
  refundedAt: null,
  receiptUploadedAt: null,
  ...over,
});
// A fixed clock before the fixture's due time; the default `now` is the real clock, which has passed it.
const BEFORE_DUE = new Date('2026-12-04T10:00:00Z');

describe('buildPaymentView', () => {
  it('is null for a free registration', () => {
    expect(buildPaymentView(row({ feeVnd: 0, paymentCode: null, paymentDueAt: null }), ctx(), true)).toBeNull();
  });

  it('shows the transfer block and the QR payload while AWAITING', () => {
    const view = buildPaymentView(row(), ctx(), true, BEFORE_DUE)!;
    expect(view.state).toBe('AWAITING');
    expect(view.code).toBe('KMT7F3K9Q');
    expect(view.dueAt).toBe('2026-12-05T10:00:00.000Z');
    expect(view.canUploadReceipt).toBe(true);
    expect(view.transfer).toEqual({
      bankName: 'Vietcombank',
      bin: '970436',
      accountNumber: '0011001234567',
      accountName: 'NGUYEN VAN TEST',
      qrPayload: buildVietQrPayload({ bin: '970436', accountNumber: '0011001234567', amountVnd: 150_000, content: 'KMT7F3K9Q' }),
    });
  });

  it('hides the account once paid, refunded or unpaid', () => {
    const paid = buildPaymentView(row({ paidAt: new Date('2026-12-02T00:00:00Z') }), ctx(), true)!;
    expect(paid).toMatchObject({ state: 'PAID', transfer: null, canUploadReceipt: false, paidAt: '2026-12-02T00:00:00.000Z' });
    const refund = buildPaymentView(row({ status: 'CANCELLED', paidAt: new Date() }), ctx(), true)!;
    expect(refund).toMatchObject({ state: 'REFUND_NEEDED', transfer: null, canUploadReceipt: false });
    const unpaid = buildPaymentView(row({ status: 'CANCELLED' }), ctx(), true)!;
    expect(unpaid).toMatchObject({ state: 'UNPAID', transfer: null, canUploadReceipt: false });
  });

  it('has no transfer block without a configured bank account', () => {
    expect(buildPaymentView(row(), ctx({ bank: null }), true, BEFORE_DUE)!.transfer).toBeNull();
  });

  it('refuses uploads for a stranger or without private storage', () => {
    expect(buildPaymentView(row(), ctx(), false, BEFORE_DUE)!.canUploadReceipt).toBe(false);
    expect(buildPaymentView(row(), ctx({ receiptsEnabled: false }), true, BEFORE_DUE)!.canUploadReceipt).toBe(false);
  });

  it('hides the account from a caller who may not act on the row', () => {
    expect(buildPaymentView(row(), ctx(), false, BEFORE_DUE)!.transfer).toBeNull();
  });

  it('stops offering uploads and the account once the due time passes, while the state stays AWAITING', () => {
    const due = new Date('2026-12-05T10:00:00Z');
    const before = buildPaymentView(row(), ctx(), true, new Date(due.getTime() - 1))!;
    expect(before).toMatchObject({ canUploadReceipt: true });
    expect(before.transfer).not.toBeNull();
    for (const now of [due, new Date(due.getTime() + 60_000)]) {
      const late = buildPaymentView(row(), ctx(), true, now)!;
      expect(late).toMatchObject({ state: 'AWAITING', canUploadReceipt: false, transfer: null });
    }
  });

  it('exposes only the upload time of a receipt, never a key', () => {
    const view = buildPaymentView(row({ receiptUploadedAt: new Date('2026-12-03T01:00:00Z') }), ctx(), true)!;
    expect(view.receiptUploadedAt).toBe('2026-12-03T01:00:00.000Z');
    expect(JSON.stringify(view)).not.toMatch(/receiptKey|private\//);
  });
});
