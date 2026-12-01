import type { Prisma } from '@kamito/db';
import { publicPlayerSlug, type PublicClaimView } from '@kamito/shared';
import { CLAIM_PLAYER_SELECT, toPlayerBrief } from '../common/public-player-brief.js';

export const PUBLIC_CLAIM_SELECT = {
  id: true,
  kind: true,
  status: true,
  playerId: true,
  proposedFullName: true,
  proposedGender: true,
  proposedBirthDate: true,
  proposedClub: true,
  decisionNote: true,
  reviewedAt: true,
  createdAt: true,
  player: { select: CLAIM_PLAYER_SELECT },
} satisfies Prisma.PlayerClaimSelect;

export type PublicClaimRow = Prisma.PlayerClaimGetPayload<{ select: typeof PUBLIC_CLAIM_SELECT }>;

/** Only ever built from the caller's own rows; `proposed` exists for NEW_PROFILE only (gender/birth are cleared at decision). */
export function toPublicClaimView(row: PublicClaimRow): PublicClaimView {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    player: row.player ? toPlayerBrief(row.player) : null,
    profileSlug: row.status === 'APPROVED' && row.player?.isActive && row.player.isPublicProfile && !row.player.mergedIntoId ? publicPlayerSlug(row.player.id) : null,
    proposed:
      row.kind === 'NEW_PROFILE' && row.proposedFullName
        ? {
            fullName: row.proposedFullName,
            gender: row.proposedGender === 'MALE' || row.proposedGender === 'FEMALE' ? row.proposedGender : null,
            birthDate: row.proposedBirthDate ? row.proposedBirthDate.toISOString().slice(0, 10) : null,
            club: row.proposedClub,
          }
        : null,
    note: row.decisionNote,
    createdAt: row.createdAt.toISOString(),
    decidedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
  };
}
