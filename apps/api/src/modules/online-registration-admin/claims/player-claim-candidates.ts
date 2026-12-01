import type { Gender, Prisma, PrismaClient } from '@kamito/db';
import { normalizePersonName, type AdminPlayerCandidate } from '@kamito/shared';

export const CANDIDATE_LIMIT = 10;

export interface ProposedProfile {
  fullName: string;
  gender: Gender;
  birthYear: number;
}

/**
 * Dedupe aid for a proposed profile: same-gender, active, unmerged players whose normalised name equals the
 * proposed one (NAME), or share the given name and birth year (NAME_YEAR). Private players are included.
 */
export function candidateWhere(proposed: ProposedProfile): Prisma.PlayerWhereInput {
  const name = normalizePersonName(proposed.fullName);
  const givenName = name.split(' ').pop() ?? name;
  return {
    isActive: true,
    mergedIntoId: null,
    gender: proposed.gender,
    OR: [{ normalizedName: name }, { birthYear: proposed.birthYear, normalizedName: { endsWith: ` ${givenName}` } }],
  };
}

/** NAME matches rank before NAME_YEAR ones. */
export function candidateMatch(normalizedName: string, proposedFullName: string): 'NAME' | 'NAME_YEAR' {
  return normalizedName === normalizePersonName(proposedFullName) ? 'NAME' : 'NAME_YEAR';
}

export const CANDIDATE_SELECT = {
  id: true,
  code: true,
  fullName: true,
  normalizedName: true,
  publicDisplayName: true,
  club: true,
  gender: true,
  birthYear: true,
  isPublicProfile: true,
  claims: { where: { status: 'APPROVED' }, select: { id: true }, take: 1 },
} satisfies Prisma.PlayerSelect;

type CandidateRow = Prisma.PlayerGetPayload<{ select: typeof CANDIDATE_SELECT }>;

export function toCandidate({ normalizedName, claims, ...player }: CandidateRow, proposedFullName: string): AdminPlayerCandidate {
  return { ...player, linkedToAccount: claims.length > 0, match: candidateMatch(normalizedName, proposedFullName) };
}

/** Up to CANDIDATE_LIMIT duplicates, exact-name matches first; `excludeIds` hides players that cannot be the answer (the registrant own player). */
export async function findCandidates(prisma: Pick<PrismaClient, 'player'>, proposed: ProposedProfile, excludeIds: string[] = []): Promise<AdminPlayerCandidate[]> {
  const where: Prisma.PlayerWhereInput = { AND: [candidateWhere(proposed), ...(excludeIds.length ? [{ id: { notIn: excludeIds } }] : [])] };
  const byName = await prisma.player.findMany({
    where: { AND: [where, { normalizedName: normalizePersonName(proposed.fullName) }] },
    select: CANDIDATE_SELECT,
    orderBy: [{ code: 'asc' }],
    take: CANDIDATE_LIMIT,
  });
  const rest =
    byName.length < CANDIDATE_LIMIT
      ? await prisma.player.findMany({
          where: { AND: [where, { id: { notIn: byName.map((player) => player.id) } }] },
          select: CANDIDATE_SELECT,
          orderBy: [{ code: 'asc' }],
          take: CANDIDATE_LIMIT - byName.length,
        })
      : [];
  return [...byName, ...rest].map((player) => toCandidate(player, proposed.fullName));
}
