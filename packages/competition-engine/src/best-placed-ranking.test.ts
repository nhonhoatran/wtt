import type { TiebreakCriterion } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { bestPlacedCandidate, rankBestPlaced, type BestPlacedGroupInput, type StandingLike } from './best-placed-ranking.js';

const totals = { played: 3, won: 1, lost: 2, matchPoints: 4, gamesFor: 6, gamesAgainst: 7, pointsFor: 100, pointsAgainst: 110 };
const row = (entryId: string, rank: number | null, over: Partial<StandingLike> = {}): StandingLike => ({
  entryId, rank, needsManualTiebreak: false, ...totals, ...over,
});
const group = (code: string, over: Partial<typeof totals>, entryId = `${code}3`, extra: Partial<BestPlacedGroupInput> = {}): BestPlacedGroupInput => ({
  group: code, complete: true, decided: true, candidate: { entryId, ...totals, ...over }, ...extra,
});
const rank = (groups: BestPlacedGroupInput[], over: { slots?: number; criteria?: TiebreakCriterion[]; lotSeed?: string } = {}) =>
  rankBestPlaced({ groups, slots: 2, criteria: ['GAME_RATIO', 'POINT_RATIO'], lotSeed: 'seed', ...over });

describe('bestPlacedCandidate', () => {
  const rows = [row('A', 1), row('B', 2), row('C', 3), row('D', 4)];
  it('returns the (N+1)-th row', () => {
    expect(bestPlacedCandidate(rows, 2, new Set())).toMatchObject({ candidate: { entryId: 'C' }, decided: true });
  });
  it('skips a withdrawn row', () => {
    expect(bestPlacedCandidate(rows, 2, new Set(['C'])).candidate?.entryId).toBe('D');
    expect(bestPlacedCandidate(rows, 2, new Set(['A'])).candidate?.entryId).toBe('D');
  });
  it('is not decided while a manual tie sits at or above the row', () => {
    const tied = [row('A', 1), row('B', 2, { needsManualTiebreak: true }), row('C', 2, { needsManualTiebreak: true }), row('D', 4)];
    expect(bestPlacedCandidate(tied, 2, new Set()).decided).toBe(false);
    expect(bestPlacedCandidate(tied, 3, new Set()).decided).toBe(false);
    expect(bestPlacedCandidate([row('A', null), ...rows.slice(1)], 2, new Set()).decided).toBe(false);
  });
  it('ignores a manual tie below the row and a tie among withdrawn rows', () => {
    const below = [row('A', 1), row('B', 2), row('C', 3), row('D', 3, { needsManualTiebreak: true })];
    expect(bestPlacedCandidate(below, 2, new Set()).decided).toBe(true);
    const withdrawnTie = [row('A', 1, { needsManualTiebreak: true }), row('B', 2), row('C', 3)];
    expect(bestPlacedCandidate(withdrawnTie, 1, new Set(['A'])).decided).toBe(true);
  });
  it('returns null when the group is too short', () => {
    expect(bestPlacedCandidate([row('A', 1), row('B', 2), row('C', 3)], 2, new Set(['C']))).toEqual({ candidate: null, decided: true });
    expect(bestPlacedCandidate(rows, 4, new Set()).candidate).toBeNull();
  });
});

describe('rankBestPlaced', () => {
  it('compares groups of 3 and 4 per match played', () => {
    const small = group('A', { played: 2, matchPoints: 2 }, 'a3');
    const big = group('B', { played: 3, matchPoints: 4 }, 'b3');
    expect(rank([small, big]).rows.map((r) => r.entryId)).toEqual(['b3', 'a3']);
  });
  it('uses the game ratio when match points per match are equal', () => {
    const low = group('A', { gamesFor: 4, gamesAgainst: 6 }, 'low');
    const high = group('B', { gamesFor: 6, gamesAgainst: 4 }, 'high');
    const result = rank([low, high]);
    expect(result.rows.map((r) => r.entryId)).toEqual(['high', 'low']);
    expect(result.rows.every((r) => !r.byLot)).toBe(true);
  });
  it('never ranks an entry with no match played first', () => {
    const none = group('A', { played: 0, matchPoints: 0, gamesFor: 0, gamesAgainst: 0, pointsFor: 0, pointsAgainst: 0 }, 'none');
    const some = group('B', { matchPoints: 1 }, 'some');
    expect(rank([none, some]).rows.map((r) => r.entryId)).toEqual(['some', 'none']);
  });
  it('orders by the rule criteria, skipping head-to-head and lots', () => {
    const byPoints = group('A', { gamesFor: 5, gamesAgainst: 6, pointsFor: 120, pointsAgainst: 100 }, 'pts');
    const byGames = group('B', { gamesFor: 7, gamesAgainst: 5, pointsFor: 100, pointsAgainst: 120 }, 'gms');
    const criteria: TiebreakCriterion[] = ['HEAD_TO_HEAD_POINTS', 'POINT_RATIO', 'GAME_RATIO', 'DRAW_OF_LOTS'];
    expect(rank([byGames, byPoints], { criteria }).rows.map((r) => r.entryId)).toEqual(['pts', 'gms']);
    expect(rank([byPoints, byGames]).rows.map((r) => r.entryId)).toEqual(['gms', 'pts']);
  });
  it('falls back to game ratio then point ratio when the rule has no usable criterion', () => {
    const a = group('A', { pointsFor: 90 }, 'a');
    const b = group('B', { pointsFor: 105 }, 'b');
    expect(rank([a, b], { criteria: ['DRAW_OF_LOTS'] }).rows.map((r) => r.entryId)).toEqual(['b', 'a']);
  });
  it('breaks a full tie by a seeded lot, reproducibly, and marks it', () => {
    const groups = ['A', 'B', 'C', 'D', 'E'].map((g) => group(g, {}, `e-${g}`));
    const first = rank(groups, { slots: 2 });
    const again = rank([...groups].reverse(), { slots: 2 });
    expect(again.rows.map((r) => r.entryId)).toEqual(first.rows.map((r) => r.entryId));
    expect(first.rows.every((r) => r.byLot)).toBe(true);
    expect(first.rows.map((r) => r.selected)).toEqual([true, true, false, false, false]);
    const orders = new Set(['s1', 's2', 's3', 's4', 's5', 's6'].map((lotSeed) => rank(groups, { lotSeed }).rows.map((r) => r.entryId).join()));
    expect(orders.size).toBeGreaterThan(1);
  });
  it('is not final while a group is incomplete or undecided, but still ranks', () => {
    const open = group('B', { matchPoints: 1 }, 'b', { complete: false });
    const undecided = group('C', {}, 'c', { decided: false });
    const done = group('A', { matchPoints: 3 }, 'a');
    expect(rank([done, open]).final).toBe(false);
    expect(rank([done, undecided]).final).toBe(false);
    expect(rank([done, open]).rows).toHaveLength(2);
    expect(rank([done, group('D', {}, 'd')]).final).toBe(true);
  });
  it('ranks a candidate with no match played last even when every ratio of the others is 0 (1/0 rule)', () => {
    const none = group('A', { played: 0, matchPoints: 0, gamesFor: 0, gamesAgainst: 0, pointsFor: 0, pointsAgainst: 0 }, 'none');
    const lost = group('B', { played: 2, won: 0, lost: 2, matchPoints: 0, gamesFor: 0, gamesAgainst: 4, pointsFor: 20, pointsAgainst: 44 }, 'lost');
    expect(rank([none, lost]).rows.map((r) => r.entryId)).toEqual(['lost', 'none']);
    expect(rank([lost, none]).rows.map((r) => r.entryId)).toEqual(['lost', 'none']);
  });
  it('compares GAMES_WON per match played', () => {
    const fewer = group('A', { played: 2, matchPoints: 2, gamesFor: 5, gamesAgainst: 4 }, 'fewer');
    const more = group('B', { played: 3, matchPoints: 3, gamesFor: 9, gamesAgainst: 9 }, 'more');
    expect(rank([fewer, more], { criteria: ['GAMES_WON'] }).rows.map((r) => r.entryId)).toEqual(['more', 'fewer']); // 3.0 vs 2.5 per match
    const higher = group('C', { played: 2, matchPoints: 2, gamesFor: 7, gamesAgainst: 7 }, 'higher');
    expect(rank([more, higher], { criteria: ['GAMES_WON'] }).rows.map((r) => r.entryId)).toEqual(['higher', 'more']); // 3.5 vs 3.0
  });
  it('keeps two tied entries in the same order when another group candidate changes', () => {
    for (let i = 0; i < 20; i++) {
      const lotSeed = `stable-${i}`;
      const order = (other: BestPlacedGroupInput) =>
        rank([group('A', {}, 'b'), group('B', {}, 'm'), other], { lotSeed }).rows.map((r) => r.entryId).filter((id) => id === 'b' || id === 'm');
      // an untied candidate whose id sorts before ('a') or after ('z') the tied ids must not flip them
      const base = order(group('C', { matchPoints: 9 }, 'a'));
      expect(order(group('C', { matchPoints: 9 }, 'z'))).toEqual(base);
      expect(order(group('C', { matchPoints: 0 }, 'a'))).toEqual(base);
    }
  });
  it('marks lots only on a final table', () => {
    expect(rank([group('A', {}, 'a'), group('B', {}, 'b', { complete: false })]).rows.some((r) => r.byLot)).toBe(false);
    expect(rank([group('A', {}, 'a'), group('B', {}, 'b')]).rows.every((r) => r.byLot)).toBe(true);
  });
  it('skips groups without a candidate', () => {
    const none: BestPlacedGroupInput = { group: 'Z', complete: true, decided: true, candidate: null };
    expect(rank([none, group('A', {}, 'a')]).rows.map((r) => r.group)).toEqual(['A']);
  });
});
