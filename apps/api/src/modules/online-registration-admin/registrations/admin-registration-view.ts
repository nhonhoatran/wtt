import type { Prisma } from '@kamito/db';
import type { AdminRegistrationRow } from '@kamito/shared';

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

export function toAdminRegistrationRow(row: RegistrationWithRelations, drawLocked: boolean, registrantOwns: string[]): AdminRegistrationRow {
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
    // Placeholder: P23c builds the payment block from the payment columns already on `row`.
    payment: null,
    cancelReason: row.cancelReason,
  };
}
