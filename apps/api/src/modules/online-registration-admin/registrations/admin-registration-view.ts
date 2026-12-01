import type { Prisma } from '@kamito/db';
import { registrationPaymentState, toAnswers, type AdminRegistrationPayment, type AdminRegistrationRow } from '@kamito/shared';

const PLAYER_SELECT = { id: true, code: true, fullName: true, club: true, gender: true, birthYear: true } as const;

export const ADMIN_REGISTRATION_INCLUDE = {
  registrant: { select: { id: true, email: true, name: true } },
  subEvent: { select: { id: true, code: true, name: true } },
  playerA: { select: PLAYER_SELECT },
  playerB: { select: PLAYER_SELECT },
} satisfies Prisma.RegistrationInclude;

export type RegistrationWithRelations = Prisma.RegistrationGetPayload<{ include: typeof ADMIN_REGISTRATION_INCLUDE }>;

function toFlags(value: Prisma.JsonValue): AdminRegistrationRow['flags'] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.code !== 'string') return [];
    return [typeof item.playerId === 'string' ? { code: item.code, playerId: item.playerId } : { code: item.code }];
  });
}

/** Null on a free registration. Never carries the receipt key; the image comes from the admin receipt route. */
function toPayment(row: RegistrationWithRelations, names: ReadonlyMap<string, string>): AdminRegistrationPayment | null {
  const state = registrationPaymentState(row);
  if (!state || !row.paymentCode || !row.paymentDueAt) return null;
  const nameOf = (id: string | null) => (id ? (names.get(id) ?? null) : null);
  return {
    feeVnd: row.feeVnd,
    code: row.paymentCode,
    dueAt: row.paymentDueAt.toISOString(),
    state,
    paidAt: row.paidAt?.toISOString() ?? null,
    paidBy: nameOf(row.paidById),
    receipt: row.receiptUploadedAt ? { uploadedAt: row.receiptUploadedAt.toISOString() } : null,
    refundedAt: row.refundedAt?.toISOString() ?? null,
    refundedBy: nameOf(row.refundedById),
  };
}

/** `names`: display names of the admins in paidById / refundedById, one lookup per page. */
export function toAdminRegistrationRow(row: RegistrationWithRelations, drawLocked: boolean, registrantOwns: string[], names: ReadonlyMap<string, string>): AdminRegistrationRow {
  return {
    id: row.id,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    note: row.decisionNote,
    flags: toFlags(row.flags),
    drawLocked,
    registrant: row.registrant,
    registrantOwns,
    subEvent: { id: row.subEvent.id, code: row.subEvent.code, name: row.subEvent.name ?? row.subEvent.code },
    players: [row.playerA, ...(row.playerB ? [row.playerB] : [])],
    entryId: row.entryId,
    payment: toPayment(row, names),
    cancelReason: row.cancelReason,
    answers: toAnswers(row.answers),
    proposedPartner: row.status === 'PENDING' && row.partnerFullName && !row.playerB ? { fullName: row.partnerFullName, club: row.partnerClub, birthYear: row.partnerBirthDate?.getUTCFullYear() ?? null } : null,
  };
}
