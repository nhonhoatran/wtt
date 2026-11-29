import type { Gender, Prisma } from '@kamito/db';
import { normalizePersonName } from '@kamito/shared';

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
