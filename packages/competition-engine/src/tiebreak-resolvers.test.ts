import { describe, expect, it } from 'vitest';
import type { MatchContribution } from './group-match-scoring.js';
import { resolveTie, type EntryTotals, type TieContext } from './tiebreak-resolvers.js';

const totals = (gf: number, ga: number, pf: number, pa: number, rf = 0, ra = 0): EntryTotals => ({
  gamesFor: gf,
  gamesAgainst: ga,
  pointsFor: pf,
  pointsAgainst: pa,
  rubbersFor: rf,
  rubbersAgainst: ra,
});
const contribution = (over: Partial<MatchContribution>): MatchContribution => ({
  entry1: 'A',
  entry2: 'B',
  winner: 'A',
  games1: 3,
  games2: 0,
  points1: 33,
  points2: 10,
  matchPoints1: 2,
  matchPoints2: 1,
  rubbers1: 0,
  rubbers2: 0,
  ...over,
});

describe('resolveTie', () => {
  const ctx: TieContext = {
    totals: new Map([
      ['A', totals(6, 3, 100, 90)],
      ['B', totals(6, 2, 90, 100)],
      ['C', totals(6, 3, 100, 90)],
    ]),
    contributions: [contribution({}), contribution({ entry1: 'B', entry2: 'C', winner: 'B' }), contribution({ entry1: 'A', entry2: 'C', winner: 'C', games1: 0, games2: 3, points1: 10, points2: 33, matchPoints1: 1, matchPoints2: 2 })],
  };

  it('returns a single block for a one-entry set', () => {
    expect(resolveTie(['A'], ['GAME_RATIO'], ctx)).toEqual([['A']]);
  });

  it('splits by the first criterion that separates and re-resolves each subset', () => {
    expect(resolveTie(['A', 'B', 'C'], ['GAME_RATIO'], ctx)).toEqual([['B'], ['A', 'C']]);
    expect(resolveTie(['A', 'B', 'C'], ['GAME_RATIO', 'HEAD_TO_HEAD_POINTS'], ctx)).toEqual([['B'], ['C'], ['A']]);
  });

  it('falls through criteria that do not separate', () => {
    expect(resolveTie(['A', 'C'], ['GAMES_WON', 'POINT_RATIO'], ctx)).toEqual([['A', 'C']]);
    expect(resolveTie(['A', 'C'], ['GAMES_WON', 'HEAD_TO_HEAD_GAME_RATIO'], ctx)).toEqual([['C'], ['A']]);
  });

  it('stops at DRAW_OF_LOTS instead of picking', () => {
    expect(resolveTie(['A', 'C'], ['DRAW_OF_LOTS', 'HEAD_TO_HEAD_POINTS'], ctx)).toEqual([['A', 'C']]);
    expect(resolveTie(['A', 'C'], [], ctx)).toEqual([['A', 'C']]);
  });

  it('ignores matches outside the tie set for head-to-head', () => {
    expect(resolveTie(['A', 'B'], ['HEAD_TO_HEAD_POINT_RATIO'], ctx)).toEqual([['A'], ['B']]);
  });

  it('individual groups: rubber criteria (all 0/0) never change the order', () => {
    const plain = resolveTie(['A', 'B', 'C'], ['GAME_RATIO', 'HEAD_TO_HEAD_POINTS'], ctx);
    expect(resolveTie(['A', 'B', 'C'], ['RUBBER_RATIO', 'HEAD_TO_HEAD_RUBBER_RATIO', 'GAME_RATIO', 'HEAD_TO_HEAD_POINTS'], ctx)).toEqual(plain);
  });
});

describe('rubber criteria', () => {
  const ctx: TieContext = {
    totals: new Map([
      ['X', totals(20, 20, 300, 300, 5, 4)],
      ['Y', totals(20, 20, 300, 300, 6, 3)],
      ['Z', totals(20, 20, 300, 300, 4, 5)],
    ]),
    contributions: [
      contribution({ entry1: 'X', entry2: 'Y', winner: 'Y', rubbers1: 2, rubbers2: 3 }),
      contribution({ entry1: 'Y', entry2: 'Z', winner: 'Z', rubbers1: 1, rubbers2: 3 }),
      contribution({ entry1: 'Z', entry2: 'X', winner: 'X', rubbers1: 2, rubbers2: 3 }),
    ],
  };

  it('RUBBER_RATIO orders by rubbers won/lost over all ties', () => {
    expect(resolveTie(['X', 'Y', 'Z'], ['RUBBER_RATIO'], ctx)).toEqual([['Y'], ['X'], ['Z']]);
  });

  it('HEAD_TO_HEAD_RUBBER_RATIO counts only ties among the tied entries', () => {
    // Between them: X 5/5, Y 4/5, Z 5/4.
    expect(resolveTie(['X', 'Y', 'Z'], ['HEAD_TO_HEAD_RUBBER_RATIO'], ctx)).toEqual([['Z'], ['X'], ['Y']]);
    // X vs Y only: X 2/3, Y 3/2.
    expect(resolveTie(['X', 'Y'], ['HEAD_TO_HEAD_RUBBER_RATIO'], ctx)).toEqual([['Y'], ['X']]);
  });
});
