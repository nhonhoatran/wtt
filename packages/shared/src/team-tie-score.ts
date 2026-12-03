/**
 * Tie score from its rubbers (W7). A tie stops at a majority; rubbers left unplayed after that are
 * NOT_PLAYED, a derived state (stored status stays SCHEDULED), never a MatchStatus value.
 */
export type RubberState = 'SCHEDULED' | 'LIVE' | 'OFFICIAL' | 'NOT_PLAYED';

export interface TieRubberRow {
  number: number;
  status: 'SCHEDULED' | 'LIVE' | 'OFFICIAL';
  winnerSide: number | null;
}

export interface TieScore {
  score1: number;
  score2: number;
  decidedSide: 1 | 2 | null;
  /** Keyed 1..rubberCount; a rubber without a row yet is SCHEDULED. */
  states: Record<number, RubberState>;
  /** The first rubber not yet official while the tie is open; null once decided or the tie is official. */
  nextRubber: number | null;
}

export interface TieScoreOptions {
  /** The tie itself is OFFICIAL (e.g. a whole-team walkover with no rubber played): nothing is left to play. */
  tieOfficial?: boolean;
}

export const tieMajority = (rubberCount: number) => Math.floor(rubberCount / 2) + 1;

export function tieScore(rubbers: readonly TieRubberRow[], rubberCount: number, options: TieScoreOptions = {}): TieScore {
  const byNumber = new Map(rubbers.filter((r) => r.number >= 1 && r.number <= rubberCount).map((r) => [r.number, r]));
  let score1 = 0;
  let score2 = 0;
  for (const row of byNumber.values()) {
    if (row.status !== 'OFFICIAL') continue;
    if (row.winnerSide === 1) score1 += 1;
    else if (row.winnerSide === 2) score2 += 1;
  }
  const majority = tieMajority(rubberCount);
  const decidedSide: 1 | 2 | null = score1 >= majority ? 1 : score2 >= majority ? 2 : null;
  const closed = decidedSide !== null || options.tieOfficial === true;

  const states: Record<number, RubberState> = {};
  let nextRubber: number | null = null;
  for (let number = 1; number <= rubberCount; number += 1) {
    const status = byNumber.get(number)?.status ?? 'SCHEDULED';
    states[number] = closed && status === 'SCHEDULED' ? 'NOT_PLAYED' : status;
    if (!closed && nextRubber === null && status !== 'OFFICIAL') nextRubber = number;
  }
  return { score1, score2, decidedSide, states, nextRubber };
}
