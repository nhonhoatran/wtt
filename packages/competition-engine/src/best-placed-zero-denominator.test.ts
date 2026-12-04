import { describe, expect, it } from 'vitest';
import { rankBestPlaced, type BestPlacedGroupInput } from './best-placed-ranking.js';

/**
 * Golden pins (W8 37a): best-placed ranking keeps compareRatio's zero-denominator semantics. It is not
 * touched by the tiebreak-criterion policy; any change here needs its own domain decision.
 */
const base = { played: 2, won: 1, lost: 1, matchPoints: 3, gamesFor: 4, gamesAgainst: 3, pointsFor: 80, pointsAgainst: 70 };
const cand = (entryId: string, over: Partial<typeof base>): BestPlacedGroupInput => ({
  group: entryId.toUpperCase(),
  complete: true,
  decided: true,
  candidate: { entryId, ...base, ...over },
});
const order = (groups: BestPlacedGroupInput[]) => rankBestPlaced({ groups, slots: 1, lotSeed: 'seed' }).rows.map((r) => r.entryId);

describe('best-placed zero-denominator golden order (unchanged)', () => {
  it('equal match points: a swept game ratio (n/0) beats finite; 0/0 (walkovers only, played > 0) also beats finite', () => {
    const sweep = cand('sweep', { gamesFor: 4, gamesAgainst: 0 });
    const finite = cand('finite', { gamesFor: 6, gamesAgainst: 2 });
    const nothing = cand('nothing', { gamesFor: 0, gamesAgainst: 0, pointsFor: 0, pointsAgainst: 0 });
    expect(order([finite, sweep])).toEqual(['sweep', 'finite']);
    expect(order([finite, nothing])).toEqual(['nothing', 'finite']);
  });

  it('two sweeps are level on games, then fall to point ratio and games won per match', () => {
    const a = cand('a', { gamesFor: 4, gamesAgainst: 0, pointsFor: 44, pointsAgainst: 20 });
    const b = cand('b', { gamesFor: 8, gamesAgainst: 0, pointsFor: 88, pointsAgainst: 40 });
    const c = cand('c', { gamesFor: 6, gamesAgainst: 0, pointsFor: 66, pointsAgainst: 10 });
    expect(order([a, b, c])).toEqual(['c', 'b', 'a']);
    expect(order([c, b, a])).toEqual(['c', 'b', 'a']);
  });

  it('a candidate with no match played still ranks last', () => {
    const none = cand('none', { played: 0, matchPoints: 0, gamesFor: 0, gamesAgainst: 0, pointsFor: 0, pointsAgainst: 0 });
    expect(order([none, cand('x', { gamesFor: 0, gamesAgainst: 4, matchPoints: 0 })])).toEqual(['x', 'none']);
  });
});
