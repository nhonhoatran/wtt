import { describe, expect, it } from 'vitest';
import type { TiebreakCriterion } from '@kamito/shared';
import type { MatchContribution } from './group-match-scoring.js';
import { resolveTie, type EntryTotals, type TieContext } from './tiebreak-resolvers.js';

/**
 * Zero-denominator policy at the tiebreak criteria (W8 37a). A ratio with nothing contested (0/0, e.g. every
 * tie was a walkover under COUNT_PLAYED_ONLY) is worth 0, like a side that lost everything; it never beats a
 * real ratio. A sweep (n/0, n > 0) still beats every finite ratio, and two sweeps stay equal.
 */
type Kind = 'rubbers' | 'games' | 'points';
const KINDS: readonly { kind: Kind; total: TiebreakCriterion; h2h: TiebreakCriterion }[] = [
  { kind: 'rubbers', total: 'RUBBER_RATIO', h2h: 'HEAD_TO_HEAD_RUBBER_RATIO' },
  { kind: 'games', total: 'GAME_RATIO', h2h: 'HEAD_TO_HEAD_GAME_RATIO' },
  { kind: 'points', total: 'POINT_RATIO', h2h: 'HEAD_TO_HEAD_POINT_RATIO' },
];

const totalsOf = (kind: Kind, num: number, den: number): EntryTotals => ({
  gamesFor: kind === 'games' ? num : 0,
  gamesAgainst: kind === 'games' ? den : 0,
  pointsFor: kind === 'points' ? num : 0,
  pointsAgainst: kind === 'points' ? den : 0,
  rubbersFor: kind === 'rubbers' ? num : 0,
  rubbersAgainst: kind === 'rubbers' ? den : 0,
});

const match = (kind: Kind, entry1: string, entry2: string, n1: number, n2: number): MatchContribution => ({
  entry1,
  entry2,
  winner: n1 >= n2 ? entry1 : entry2,
  games1: kind === 'games' ? n1 : 0,
  games2: kind === 'games' ? n2 : 0,
  points1: kind === 'points' ? n1 : 0,
  points2: kind === 'points' ? n2 : 0,
  matchPoints1: 1,
  matchPoints2: 1,
  rubbers1: kind === 'rubbers' ? n1 : 0,
  rubbers2: kind === 'rubbers' ? n2 : 0,
});

describe.each(KINDS)('zero denominators: $kind', ({ kind, total, h2h }) => {
  it(`${total}: a sweep beats a finite ratio, which beats nothing-contested (0/0) and lost-everything (0/n), the last two being level`, () => {
    const ctx: TieContext = {
      totals: new Map([
        ['N', totalsOf(kind, 0, 0)],
        ['S', totalsOf(kind, 3, 0)],
        ['F', totalsOf(kind, 5, 1)],
        ['L', totalsOf(kind, 0, 4)],
      ]),
      contributions: [],
    };
    const blocks = resolveTie(['N', 'S', 'F', 'L'], [total], ctx).map((b) => [...b].sort());
    expect(blocks).toEqual([['S'], ['F'], ['L', 'N']]);
  });

  it(`${total}: two sweeps stay level whatever their numerators (current semantics)`, () => {
    const ctx: TieContext = { totals: new Map([['A', totalsOf(kind, 3, 0)], ['B', totalsOf(kind, 7, 0)]]), contributions: [] };
    expect(resolveTie(['A', 'B'], [total], ctx)).toEqual([['A', 'B']]);
  });

  it(`${h2h}: walkover-only head-to-head (0/0) is below a sweep and not above a loss`, () => {
    // Among N, S, F: S beats F; N played walkovers against both (nothing contested).
    const ctx: TieContext = {
      totals: new Map(['N', 'S', 'F'].map((id) => [id, totalsOf(kind, 0, 0)])),
      contributions: [match(kind, 'S', 'F', 3, 0), match(kind, 'N', 'S', 0, 0), match(kind, 'N', 'F', 0, 0)],
    };
    const blocks = resolveTie(['N', 'S', 'F'], [h2h], ctx).map((b) => [...b].sort());
    expect(blocks).toEqual([['S'], ['F', 'N']]);
  });
});

describe('zero denominators: unaffected paths', () => {
  it('matches, games won and points criteria never see a zero denominator', () => {
    const ctx: TieContext = { totals: new Map([['A', totalsOf('games', 4, 0)], ['B', totalsOf('games', 2, 0)]]), contributions: [] };
    expect(resolveTie(['A', 'B'], ['GAMES_WON'], ctx)).toEqual([['A'], ['B']]);
  });
});
