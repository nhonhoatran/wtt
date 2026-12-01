import { buildVietQrPayload, registrationPaymentState, type BankAccount, type PublicRegistrationPayment, type RegistrationStatusName } from '@kamito/shared';

/** Everything the payment block reads from a Registration row. */
export interface PaymentRow {
  feeVnd: number;
  status: RegistrationStatusName;
  paymentCode: string | null;
  paymentDueAt: Date | null;
  paidAt: Date | null;
  refundedAt: Date | null;
  receiptUploadedAt: Date | null;
}

/** Per-request inputs: the receiving account (null until BTC configures it) and whether receipts have a private home. */
export interface PaymentViewContext {
  bank: BankAccount | null;
  receiptsEnabled: boolean;
}

/**
 * Pure payment block of a visitor view. `mayAct` = the caller may cancel the row (registrant or owner of a named player).
 * The account, QR and uploads stop at the due time (the state stays AWAITING until the sweep runs); no storage key ever appears here.
 */
export function buildPaymentView(row: PaymentRow, ctx: PaymentViewContext, mayAct: boolean, now: Date = new Date()): PublicRegistrationPayment | null {
  const state = registrationPaymentState(row);
  if (state === null || row.paymentCode === null || row.paymentDueAt === null) return null;
  const open = state === 'AWAITING' && now < row.paymentDueAt;
  return {
    feeVnd: row.feeVnd,
    code: row.paymentCode,
    dueAt: row.paymentDueAt.toISOString(),
    state,
    paidAt: row.paidAt ? row.paidAt.toISOString() : null,
    receiptUploadedAt: row.receiptUploadedAt ? row.receiptUploadedAt.toISOString() : null,
    canUploadReceipt: open && mayAct && ctx.receiptsEnabled,
    transfer:
      open && mayAct && ctx.bank
        ? {
            bankName: ctx.bank.bankName,
            bin: ctx.bank.bin,
            accountNumber: ctx.bank.accountNumber,
            accountName: ctx.bank.accountName,
            qrPayload: buildVietQrPayload({ bin: ctx.bank.bin, accountNumber: ctx.bank.accountNumber, amountVnd: row.feeVnd, content: row.paymentCode }),
          }
        : null,
  };
}
