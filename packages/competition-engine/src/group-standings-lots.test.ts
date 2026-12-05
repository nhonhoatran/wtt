import type { TiebreakCriterion } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { drawLots } from './group-lot-draw.js';
import { calculateGroupStandings } from './group-standings-calculator.js';
import type { GroupMatchInput, GroupScoringRuleInput, MatchFormatInput } from './group-match-scoring.js';

const format: MatchFormatInput = { bestOf: 5, pointsPerGame: 11 };
const withLots: TiebreakCriterion[] = ['HEAD_TO_HEAD_POINTS', 'DRAW_OF_LOTS'];
const rule = (over: Partial<GroupScoringRuleInput> = {}, tiebreakers: TiebreakCriterion[] = withLots): GroupScoringRuleInput => ({
  pointsWin: 2,
  pointsLoss: 1,
  pointsWalkoverLoss: 0,
  pointsUnfinishedLoss: 0,
  unfinishedMatchScoring: 'COUNT_PLAYED_ONLY',
  awardedGamePoints: null,
  tiebreakers,
  ...over,
});
/** Winner takes every game 11-5 (3-0), so cyclic results leave every criterion level. */
const win = (winner: string, loser: string, over: Partial<GroupMatchInput> = {}): GroupMatchInput => ({
  side1EntryId: winner,
  side2EntryId: loser,
  status: 'OFFICIAL',
  resultType: 'NORMAL',
  winnerSide: 1,
  games: [{ score1: 11, score2: 5 }, { score1: 11, score2: 5 }, { score1: 11, score2: 5 }],
  ...over,
});
const cycle = [win('A', 'B'), win('B', 'C'), win('C', 'A')];
const run = (matches: GroupMatchInput[], r: GroupScoringRuleInput, extra: { lotKey?: string; manualRanks?: Record<string, number> } = {}) =>
  calculateGroupStandings({ entryIds: ['A', 'B', 'C'], matches, rule: r, format, advancePerGroup: 2, ...extra });

describe('automatic lot', () => {
  it('orders a 3-way unbreakable tie in a finished group', () => {
    const result = run(cycle, rule({ autoDrawLots: true }), { lotKey: 'seed:lot:A' });
    expect(result.rows.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(result.rows.every((r) => r.byLot && !r.needsManualTiebreak && r.manualRank === null)).toBe(true);
    expect(result.rows.map((r) => r.qualified)).toEqual([true, true, false]);
  });

  it('is reproducible for the same key', () => {
    const a = run(cycle, rule({ autoDrawLots: true }), { lotKey: 'k1' }).rows.map((r) => r.entryId);
    expect(run(cycle, rule({ autoDrawLots: true }), { lotKey: 'k1' }).rows.map((r) => r.entryId)).toEqual(a);
    expect(Array.from({ length: 20 }, (_, i) => run(cycle, rule({ autoDrawLots: true }), { lotKey: `k${i}` }).rows.map((r) => r.entryId).join()).some((o) => o !== a.join())).toBe(true);
  });

  it('keeps the shared provisional rank while the group is unfinished', () => {
    const open: GroupMatchInput[] = [win('A', 'C'), win('B', 'D'), { ...win('A', 'B'), status: 'SCHEDULED', resultType: null, winnerSide: null, games: [] }];
    const result = calculateGroupStandings({ entryIds: ['A', 'B', 'C', 'D'], matches: open, rule: rule({ autoDrawLots: true }), format, advancePerGroup: 2, lotKey: 'k' });
    expect(result.complete).toBe(false);
    expect(result.rows.every((r) => !r.byLot)).toBe(true);
    expect(result.rows.filter((r) => r.needsManualTiebreak && r.rank === 1).map((r) => r.entryId).sort()).toEqual(['A', 'B']);
  });

  it('stays manual without the DRAW_OF_LOTS criterion', () => {
    const result = run(cycle, rule({ autoDrawLots: true }, ['HEAD_TO_HEAD_POINTS']), { lotKey: 'k' });
    expect(result.rows.every((r) => r.needsManualTiebreak && !r.byLot && r.rank === 1)).toBe(true);
  });

  it('stays manual when autoDrawLots is false or absent, or no key is given', () => {
    for (const r of [rule({ autoDrawLots: false }), rule()]) {
      expect(run(cycle, r, { lotKey: 'k' }).rows.every((row) => row.needsManualTiebreak && !row.byLot)).toBe(true);
    }
    expect(run(cycle, rule({ autoDrawLots: true })).rows.every((row) => row.needsManualTiebreak && !row.byLot)).toBe(true);
  });

  it('lets a valid manual order win over the lot', () => {
    const result = run(cycle, rule({ autoDrawLots: true }), { lotKey: 'k', manualRanks: { C: 1, A: 2, B: 3 } });
    expect(result.rows.map((r) => r.entryId)).toEqual(['C', 'A', 'B']);
    expect(result.rows.every((r) => !r.byLot && !r.needsManualTiebreak)).toBe(true);
  });

  it('matches today for tables the lot never touches', () => {
    const table = [win('A', 'B'), win('A', 'C'), win('B', 'C')];
    const off = run(table, rule()).rows;
    const on = run(table, rule({ autoDrawLots: true }), { lotKey: 'k' }).rows.map(({ byLot, ...row }) => ({ ...row, byLot: false, ignored: byLot }));
    expect(on.map(({ ignored, ...row }) => row)).toEqual(off);
    expect(on.every((r) => r.ignored === false)).toBe(true);
  });
});

describe('lot edge cases', () => {
  it('never orders a group whose results are all voided', () => {
    const voided = cycle.map((m) => ({ ...m, isVoided: true }));
    const result = run(voided, rule({ autoDrawLots: true }), { lotKey: 'k' });
    expect(result.rows.every((r) => !r.byLot && r.needsManualTiebreak && r.rank === 1)).toBe(true);
  });

  it('draws adjacent tied blocks separately, each with its own key', () => {
    // A and B beat C and D; the A-B and C-D matches are voided, so {A,B} and {C,D} stay tied inside their blocks.
    const matches = [win('A', 'C'), win('A', 'D'), win('B', 'C'), win('B', 'D'), win('A', 'B', { isVoided: true }), win('C', 'D', { isVoided: true })];
    const result = calculateGroupStandings({ entryIds: ['A', 'B', 'C', 'D'], matches, rule: rule({ autoDrawLots: true }), format, advancePerGroup: 2, lotKey: 'k' });
    expect(result.rows.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(result.rows.every((r) => r.byLot)).toBe(true);
    expect(result.rows.map((r) => r.entryId)).toEqual([...drawLots(['A', 'B'], 'k:1:A,B'), ...drawLots(['C', 'D'], 'k:3:C,D')]);
  });
});

describe('disqualified loss points', () => {
  const dq = [win('A', 'B', { resultType: 'DISQUALIFIED' })];
  const points = (r: GroupScoringRuleInput) => calculateGroupStandings({ entryIds: ['A', 'B'], matches: dq, rule: r, format, advancePerGroup: 1 }).rows.find((x) => x.entryId === 'B')?.matchPoints;

  it('uses pointsDisqualifiedLoss when set', () => {
    expect(points(rule({ pointsUnfinishedLoss: 1, pointsDisqualifiedLoss: 0 }))).toBe(0);
  });

  it('falls back to pointsUnfinishedLoss when null or absent', () => {
    expect(points(rule({ pointsUnfinishedLoss: 1, pointsDisqualifiedLoss: null }))).toBe(1);
    expect(points(rule({ pointsUnfinishedLoss: 1 }))).toBe(1);
  });
});
