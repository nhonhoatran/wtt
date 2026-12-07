import { buildVietQrPayload, isMembershipValid, type BankAccount, type PublicMembershipView, type PublicPlayerLookupItem } from '@kamito/shared';

interface Row {
  status: 'PENDING' | 'PAID' | 'WAIVED';
  amountVnd: number;
  paidAt: Date | null;
  paymentCode: string | null;
}

/**
 * Pure membership block of a visitor view. The amount is the row's snapshot once a code exists (the QR fixes it) or the row is decided;
 * before that it is the current fee. The account and QR appear only while the year is unpaid and a code was issued.
 */
export function buildMembershipView(player: PublicPlayerLookupItem, year: number, row: Row | null, fee: number, bank: BankAccount | null): PublicMembershipView {
  const code = row?.paymentCode ?? null;
  // A PENDING row without a code (an admin undo) means nothing was sent: the visitor sees "not paid", like no row.
  const status = !row || (row.status === 'PENDING' && !code) ? 'NONE' : row.status;
  const unpaid = !isMembershipValid(status);
  const amountVnd = row && (code || !unpaid) ? row.amountVnd : fee;
  return {
    player,
    year,
    status,
    amountVnd,
    paidAt: row?.paidAt ? row.paidAt.toISOString() : null,
    code,
    canRequestCode: unpaid && !code && amountVnd > 0 && bank !== null,
    transfer:
      unpaid && code && amountVnd > 0 && bank
        ? {
            bankName: bank.bankName,
            bin: bank.bin,
            accountNumber: bank.accountNumber,
            accountName: bank.accountName,
            qrPayload: buildVietQrPayload({ bin: bank.bin, accountNumber: bank.accountNumber, amountVnd, content: code }),
          }
        : null,
  };
}
