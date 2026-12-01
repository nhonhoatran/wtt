import type { Prisma } from '@kamito/db';
import { publicScope } from '../public-scope/public-scope.js';

const sideOf = (playerIds: string[], status?: 'CONFIRMED'): Prisma.EntryWhereInput => ({
  ...(status && { status }),
  competitor: { OR: [{ playerId: { in: playerIds } }, { pair: { OR: [{ playerAId: { in: playerIds } }, { playerBId: { in: playerIds } }] } }] },
});

/** Matches where any of the players is on side 1 or side 2 (a singles competitor or either member of a pair); `status` also requires that entry to have it. */
export function publicPlayerSideWhere(playerIds: string[], status?: 'CONFIRMED'): Prisma.MatchWhereInput {
  const entry = sideOf(playerIds, status);
  return { OR: [{ side1Entry: entry }, { side2Entry: entry }] };
}

/** The one definition of a player's public results; the results list and the win-loss record both use it. */
export function publicPlayerResultsWhere(playerId: string): Prisma.MatchWhereInput {
  return { AND: [
    publicScope.matchIn({}),
    { status: 'OFFICIAL', isVoided: false },
    publicPlayerSideWhere([playerId]),
  ] };
}

/** Wins and losses restricted to the player's own side of each result. */
export function publicPlayerOutcomeWhere(playerId: string, outcome: 'win' | 'loss'): Prisma.MatchWhereInput {
  const entry = sideOf([playerId]);
  const own = outcome === 'win' ? [1, 2] : [2, 1];
  return { AND: [
    publicPlayerResultsWhere(playerId),
    { OR: [{ winnerSide: own[0], side1Entry: entry }, { winnerSide: own[1], side2Entry: entry }] },
  ] };
}
