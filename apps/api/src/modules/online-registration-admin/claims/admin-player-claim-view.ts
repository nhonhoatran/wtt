import type { Prisma } from '@kamito/db';
import type { AdminPlayerClaimRow } from '@kamito/shared';

export const CLAIM_ROW_INCLUDE = {
  publicUser: { select: { id: true, email: true, name: true } },
  player: { select: { id: true, code: true, fullName: true, publicDisplayName: true, club: true, birthYear: true, isActive: true, mergedIntoId: true } },
} satisfies Prisma.PlayerClaimInclude;

type ClaimRow = Prisma.PlayerClaimGetPayload<{ include: typeof CLAIM_ROW_INCLUDE }>;

/** The list never carries a date of birth; only the birth year of a proposed profile. */
export function toClaimRow(claim: ClaimRow, otherActiveClaims: number): AdminPlayerClaimRow {
  const { player } = claim;
  return {
    id: claim.id,
    kind: claim.kind,
    status: claim.status,
    createdAt: claim.createdAt.toISOString(),
    reviewedAt: claim.reviewedAt?.toISOString() ?? null,
    note: claim.decisionNote,
    publicUser: claim.publicUser,
    player: player && {
      id: player.id,
      code: player.code,
      fullName: player.fullName,
      publicDisplayName: player.publicDisplayName,
      club: player.club,
      birthYear: player.birthYear,
      isActive: player.isActive,
      merged: player.mergedIntoId !== null,
    },
    proposed:
      claim.kind === 'NEW_PROFILE' && claim.proposedFullName
        ? {
            fullName: claim.proposedFullName,
            gender: claim.proposedGender,
            birthYear: claim.proposedBirthDate?.getUTCFullYear() ?? null,
            club: claim.proposedClub,
          }
        : null,
    otherActiveClaims,
  };
}
