import type { Prisma } from '@kamito/db';
import type { GroupStandingsService } from '../groups/group-standings.service.js';
import type { MatchDetailRow } from '../matches/match-result-view.js';
import { advanceLoser, advanceWinner, type AdvanceOutcome } from './bracket-advance.js';
import { umpireToFreeze, type MatchActor } from './match-write-scope.js';

type Tx = Prisma.TransactionClient;

export interface OfficialResult {
  resultType: 'NORMAL' | 'WALKOVER' | 'RETIRED' | 'DISQUALIFIED';
  winnerSide: 1 | 2;
  games1: number;
  games2: number;
}

/**
 * Makes a locked, ready match OFFICIAL with `result` (umpire frozen for played results), then moves its winner
 * (and a semifinal loser) on or recomputes its group. Shared by a match confirm and the deciding rubber of a tie.
 */
export async function applyOfficialResult(tx: Tx, standings: GroupStandingsService, m: MatchDetailRow, result: OfficialResult, actor: MatchActor): Promise<AdvanceOutcome> {
  const now = new Date();
  const frozenUmpire = await umpireToFreeze(tx, m, actor, result.resultType);
  await tx.match.update({
    where: { id: m.id },
    data: { ...result, status: 'OFFICIAL', startedAt: m.startedAt ?? now, officialAt: now, officialById: actor.id, ...(frozenUmpire === undefined ? {} : { umpireUserId: frozenUmpire }), version: { increment: 1 } },
  });

  if (m.groupId) {
    await standings.recompute(tx, m.groupId);
    return { matchNos: [], entryIds: [] };
  }
  const winnerEntryId = (result.winnerSide === 1 ? m.side1EntryId : m.side2EntryId) as string;
  const advanced = await advanceWinner(tx, m, winnerEntryId);
  const loserEntryId = result.winnerSide === 1 ? m.side2EntryId : m.side1EntryId;
  const moved = loserEntryId ? await advanceLoser(tx, m, loserEntryId) : null;
  if (moved) {
    advanced.matchNos = [...new Set([...advanced.matchNos, ...moved.matchNos])];
    advanced.entryIds = [...new Set([...advanced.entryIds, ...moved.entryIds])];
  }
  return advanced;
}
