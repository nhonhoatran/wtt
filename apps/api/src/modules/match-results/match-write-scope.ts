import type { Prisma } from '@kamito/db';
import { canEnterMatch, matchScopeOf, resultTypesFor, type EnteredResultType, type UserRoleName } from '@kamito/shared';
import type { MatchDetailRow } from '../matches/match-result-view.js';
import { effectiveUmpireId } from '../officials/effective-umpire.js';
import { matchNotAssigned, resultTypeNotAllowed, retiredNeedsPlay } from './match-result-errors.js';

type Tx = Prisma.TransactionClient;

export interface MatchActor {
  id: string;
  role: UserRoleName;
}

/** An umpire writes only the matches it umpires now; desk roles are not scoped. Call it inside the locked write. */
export async function assertMayWrite(tx: Tx, m: MatchDetailRow, actor: MatchActor): Promise<void> {
  if (matchScopeOf(actor.role) === 'all') return;
  if (canEnterMatch(actor.role, actor.id, await effectiveUmpireId(tx, m))) return;
  throw matchNotAssigned();
}

export function assertResultTypeAllowed(role: UserRoleName, resultType: EnteredResultType): void {
  if (!resultTypesFor(role).includes(resultType)) throw resultTypeNotAllowed();
}

/** An umpire's retirement needs a started match with a point on the board; otherwise it would be a walkover in disguise. */
export function assertRetirementPlayed(role: UserRoleName, m: Pick<MatchDetailRow, 'status'>, games: readonly { score1: number; score2: number }[]): void {
  if (matchScopeOf(role) === 'all') return;
  if (m.status !== 'LIVE' || !games.some((g) => g.score1 + g.score2 > 0)) throw retiredNeedsPlay();
}

/**
 * The umpire a confirmed result is played with, or undefined when there is none to record (walkover, disqualification).
 * An umpire actor already passed assertMayWrite, so it is the effective umpire: no second read of the table.
 */
export async function umpireToFreeze(tx: Tx, m: MatchDetailRow, actor: MatchActor, resultType: EnteredResultType): Promise<string | null | undefined> {
  if (resultType !== 'NORMAL' && resultType !== 'RETIRED') return undefined;
  if (matchScopeOf(actor.role) === 'assigned') return actor.id;
  return m.umpireUserId ?? effectiveUmpireId(tx, m);
}
