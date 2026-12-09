import { competitionRank } from './competition-rank.js';
import { replayElo, type EloBreakdownItem, type EloEventInfo, type EloMatchInput, type EloParams } from './elo-rating.js';
import type { SnapshotRowDraft } from './types.js';

export const ELO_BREAKDOWN_MAX = 20;

export interface BuildEloSnapshotInput {
  matches: EloMatchInput[];
  events: ReadonlyMap<string, EloEventInfo>;
  params: EloParams;
  playerNames: ReadonlyMap<string, string>;
  /** playerId -> rank in the latest published ELO snapshot of the same list. */
  previousRanks: ReadonlyMap<string, number>;
}

/** Same row shape as the placement builder; `points` is the rounded rating, `resultsCounted` the rated matches. */
export function buildEloSnapshotRows(input: BuildEloSnapshotInput): SnapshotRowDraft[] {
  const states = replayElo(input.matches, input.events, input.params);
  const candidates = [...states].map(([playerId, state]) => ({
    playerId,
    total: Math.round(state.rating),
    counted: state.matches,
    fullName: input.playerNames.get(playerId) ?? '',
  }));

  return competitionRank(candidates).map((c) => {
    const previousRank = input.previousRanks.get(c.playerId) ?? null;
    const history: EloBreakdownItem[] = states.get(c.playerId)!.history;
    return {
      playerId: c.playerId,
      rank: c.rank,
      previousRank,
      movement: previousRank === null ? null : previousRank - c.rank,
      points: c.total,
      resultsCounted: c.counted,
      breakdown: history.slice(-ELO_BREAKDOWN_MAX).reverse(),
    };
  });
}
