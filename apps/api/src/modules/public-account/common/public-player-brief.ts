import type { Prisma } from '@kamito/db';
import type { PublicPlayerLookupItem } from '@kamito/shared';

export const PLAYER_BRIEF_SELECT = { id: true, fullName: true, publicDisplayName: true, club: true } satisfies Prisma.PlayerSelect;

/** Claim view only: what decides whether an approved claim links to a public profile (same rule as PUBLIC_PROFILE_WHERE). */
export const CLAIM_PLAYER_SELECT = { ...PLAYER_BRIEF_SELECT, isActive: true, isPublicProfile: true, mergedIntoId: true } satisfies Prisma.PlayerSelect;

export type PlayerBriefRow = Prisma.PlayerGetPayload<{ select: typeof PLAYER_BRIEF_SELECT }>;

/** Whitelist for visitors: an alias suppresses the legal name; no code, birth data or contact. */
export const toPlayerBrief = (row: PlayerBriefRow): PublicPlayerLookupItem => ({
  id: row.id,
  name: row.publicDisplayName ?? row.fullName,
  club: row.club,
});
