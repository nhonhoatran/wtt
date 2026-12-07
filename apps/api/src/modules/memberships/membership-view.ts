import type { Membership } from '@kamito/db';
import type { AdminMembershipRow } from '@kamito/shared';

type PlayerRef = { id: string; code: string; fullName: string };

/** One player-year as the admin list shows it; a missing row reads "NONE". */
export function toMembershipRow(player: PlayerRef, year: number, row: Membership | null | undefined, feeVnd: number): AdminMembershipRow {
  return {
    playerId: player.id,
    playerCode: player.code,
    fullName: player.fullName,
    year: row?.year ?? year,
    feeVnd,
    status: row?.status ?? 'NONE',
    amountVnd: row?.amountVnd ?? null,
    paidAt: row?.paidAt ? row.paidAt.toISOString() : null,
    paymentCode: row?.paymentCode ?? null,
    note: row?.note ?? null,
  };
}
