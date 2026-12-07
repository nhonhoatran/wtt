import type { Membership } from '@kamito/db';

/** The payment facts of a row, for audit trails (a missing row reads status NONE). */
export function membershipSnapshot(row: Pick<Membership, 'status' | 'paidAt' | 'note' | 'paymentCode' | 'amountVnd'> | null) {
  return {
    status: row?.status ?? 'NONE',
    paidAt: row?.paidAt ? row.paidAt.toISOString() : null,
    note: row?.note ?? null,
    paymentCode: row?.paymentCode ?? null,
    amountVnd: row?.amountVnd ?? null,
  };
}
