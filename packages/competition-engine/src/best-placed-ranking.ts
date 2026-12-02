import type { TiebreakCriterion } from '@kamito/shared';
import { compareRatio, type Ratio } from './ratio-compare.js';
import { createRng } from './seeded-random.js';

/** Stored standing totals of one entry (no match reload needed). */
export interface BestPlacedTotals {
  played: number;
  won: number;
  lost: number;
  matchPoints: number;
  gamesFor: number;
  gamesAgainst: number;
  pointsFor: number;
  pointsAgainst: number;
}
export interface StandingLike extends BestPlacedTotals {
  entryId: string;
  rank: number | null;
  needsManualTiebreak: boolean;
}
type Candidate = BestPlacedTotals & { entryId: string };

/** Rows in rank order; returns the (advance+1)-th eligible row and whether its place is settled. */
export function bestPlacedCandidate(
  rows: readonly StandingLike[],
  advancePerGroup: number,
  withdrawnIds: ReadonlySet<string>,
): { candidate: Candidate | null; decided: boolean } {
  let eligible = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as StandingLike;
    if (withdrawnIds.has(row.entryId)) continue;
    if (eligible++ !== advancePerGroup) continue;
    // Settled = no unresolved tie at or above this row (withdrawn rows never qualify, so they do not count).
    const decided = rows.slice(0, i + 1).every((r) => withdrawnIds.has(r.entryId) || (r.rank !== null && !r.needsManualTiebreak));
    const { entryId, played, won, lost, matchPoints, gamesFor, gamesAgainst, pointsFor, pointsAgainst } = row;
    return { candidate: { entryId, played, won, lost, matchPoints, gamesFor, gamesAgainst, pointsFor, pointsAgainst }, decided };
  }
  return { candidate: null, decided: true };
}

export interface BestPlacedGroupInput {
  group: string;
  complete: boolean;
  decided: boolean;
  candidate: Candidate | null;
}
export interface BestPlacedInput {
  groups: readonly BestPlacedGroupInput[];
  slots: number;
  criteria: readonly TiebreakCriterion[];
  lotSeed: string;
}
export interface BestPlacedRow extends BestPlacedTotals {
  entryId: string;
  group: string;
  rank: number;
  selected: boolean;
  byLot: boolean;
}
export interface BestPlacedResult {
  rows: BestPlacedRow[];
  final: boolean;
}

/** Per-match value; a candidate with no match played counts 0 and never causes den 0. */
const perMatch = (num: number, played: number): Ratio => (played === 0 ? { num: 0, den: 1 } : { num, den: played });

type Comparator = (a: BestPlacedTotals, b: BestPlacedTotals) => number;

const GAME_RATIO: Comparator = (a, b) => compareRatio({ num: a.gamesFor, den: a.gamesAgainst }, { num: b.gamesFor, den: b.gamesAgainst });
const POINT_RATIO: Comparator = (a, b) => compareRatio({ num: a.pointsFor, den: a.pointsAgainst }, { num: b.pointsFor, den: b.pointsAgainst });
const GAMES_WON: Comparator = (a, b) => compareRatio(perMatch(a.gamesFor, a.played), perMatch(b.gamesFor, b.played));
const MATCH_POINTS: Comparator = (a, b) => compareRatio(perMatch(a.matchPoints, a.played), perMatch(b.matchPoints, b.played));

/** A candidate with no match played ranks after everyone who played (0/0 ratios must never win). */
const PLAYED_FIRST: Comparator = (a, b) => Number(a.played > 0) - Number(b.played > 0);

/** HEAD_TO_HEAD_* needs same-group matches and DRAW_OF_LOTS is the seeded lot below: both are skipped (explicit null, so a new criterion must be decided here). */
const COMPARATORS: Record<TiebreakCriterion, Comparator | null> = {
  HEAD_TO_HEAD_POINTS: null,
  HEAD_TO_HEAD_GAME_RATIO: null,
  HEAD_TO_HEAD_POINT_RATIO: null,
  GAME_RATIO,
  POINT_RATIO,
  GAMES_WON,
  DRAW_OF_LOTS: null,
};

/**
 * Ranks the place-(N+1) candidates across groups: points per match, then the rule's ratio criteria
 * (GAME_RATIO then POINT_RATIO when none remain), then a lot: every entry draws its own key from
 * `lotSeed` and its id (same input -> same order). Rows are ranked even while provisional (no lot marks then); `final` needs every group complete and decided.
 */
export function rankBestPlaced(input: BestPlacedInput): BestPlacedResult {
  const entries = input.groups.flatMap((g) => (g.candidate ? [{ ...g.candidate, group: g.group }] : []));
  const fromRule = input.criteria.flatMap((c) => COMPARATORS[c] ?? []);
  const comparators = [PLAYED_FIRST, MATCH_POINTS, ...(fromRule.length > 0 ? fromRule : [GAME_RATIO, POINT_RATIO])];
  const compare: Comparator = (a, b) => {
    for (const c of comparators) {
      const d = c(a, b);
      if (d !== 0) return -Math.sign(d); // larger first
    }
    return 0;
  };

  // Each entry draws its own key, so another group's candidate changing never flips two tied entries.
  const lotKey = new Map(entries.map((e) => [e.entryId, createRng(`${input.lotSeed}:best-placed:${e.entryId}`).next()]));
  const byKey = (a: { entryId: string }, b: { entryId: string }) =>
    (lotKey.get(a.entryId) as number) - (lotKey.get(b.entryId) as number) || (a.entryId < b.entryId ? -1 : a.entryId > b.entryId ? 1 : 0);
  const sorted = [...entries].sort((a, b) => compare(a, b) || byKey(a, b));
  const final = input.groups.every((g) => g.complete && g.decided);
  const rows = sorted.map((e, i): BestPlacedRow => {
    const prev = sorted[i - 1];
    const next = sorted[i + 1];
    const tied = (prev !== undefined && compare(prev, e) === 0) || (next !== undefined && compare(e, next) === 0);
    return { ...e, rank: i + 1, selected: i < input.slots, byLot: final && tied };
  });
  return { rows, final };
}
