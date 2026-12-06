import { Prisma } from '@kamito/db';
import { publicPlayerSlug } from '@kamito/shared';

/**
 * The one definition of a player with a public profile: active, opted in and not merged into another player.
 * Every public query, raw SQL fragment and serializer takes the rule from here.
 * `lookupVisiblePlayerWhere` (player lookup) is a different, wider rule and stays separate.
 */
export const PUBLIC_PROFILE_WHERE = { isActive: true, isPublicProfile: true, mergedIntoId: null } satisfies Prisma.PlayerWhereInput;

const SQL_ALIAS = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Raw-SQL form of PUBLIC_PROFILE_WHERE for a "Player" row aliased `alias` (a code constant, never user input). */
export function publicProfileSql(alias: string): Prisma.Sql {
  if (!SQL_ALIAS.test(alias)) throw new Error(`Invalid SQL alias: ${alias}`);
  const a = Prisma.raw(alias);
  return Prisma.sql`(${a}."isActive" = true AND ${a}."isPublicProfile" = true AND ${a}."mergedIntoId" IS NULL)`;
}

export interface PublicProfileFlags {
  isActive: boolean;
  isPublicProfile: boolean;
  mergedIntoId: string | null;
}

export const hasPublicProfile = (p: PublicProfileFlags): boolean => p.isActive && p.isPublicProfile && !p.mergedIntoId;

/** Public profile slug, or null when the player has no public profile. */
export const publicProfileSlug = (p: PublicProfileFlags & { id: string }): string | null => (hasPublicProfile(p) ? publicPlayerSlug(p.id) : null);

/** Fields every public player name needs: names, club and the flags that decide the profile link. */
export const PUBLIC_PLAYER_NAME_SELECT = {
  id: true,
  fullName: true,
  fullNameEn: true,
  publicDisplayName: true,
  club: true,
  isPublicProfile: true,
  isActive: true,
  mergedIntoId: true,
} satisfies Prisma.PlayerSelect;
