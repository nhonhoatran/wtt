import { describe, expect, it } from 'vitest';
import type { GroupMatchInput, GroupScoringRuleInput } from './group-match-scoring.js';
import { calculateGroupStandings } from './group-standings-calculator.js';

/**
 * Golden fixture (0/0 = 0, lead-chosen 2026-12-04 under the owner's --auto instruction, owner may veto).
 * A beat B by walkover, C beat A by walkover, B beat C 3-0; a walkover loss is worth 1 point, so all three have 3.
 * COUNT_PLAYED_ONLY: A's game ratio between them is 0/0 (nothing played). AWARD_REMAINING_TO_WINNER: a walkover
 * awards the winner its games, so 0/0 cannot occur and the order is unchanged by the policy.
 */
const rule = (mode: GroupScoringRuleInput['unfinishedMatchScoring']): GroupScoringRuleInput => ({
  pointsWin: 2,
  pointsLoss: 1,
  pointsWalkoverLoss: 1,
  pointsUnfinishedLoss: 1,
  unfinishedMatchScoring: mode,
  awardedGamePoints: 11,
  tiebreakers: ['HEAD_TO_HEAD_POINTS', 'HEAD_TO_HEAD_GAME_RATIO', 'HEAD_TO_HEAD_POINT_RATIO', 'DRAW_OF_LOTS'],
});
const threeGames = [1, 2, 3].map(() => ({ score1: 11, score2: 5 }));
const m = (a: string, b: string, walkover = false): GroupMatchInput => ({
  side1EntryId: a,
  side2EntryId: b,
  status: 'OFFICIAL',
  resultType: walkover ? 'WALKOVER' : 'NORMAL',
  winnerSide: 1,
  games: walkover ? [] : threeGames,
});
const standings = (mode: GroupScoringRuleInput['unfinishedMatchScoring']) =>
  calculateGroupStandings({
    entryIds: ['A', 'B', 'C'],
    matches: [m('A', 'B', true), m('C', 'A', true), m('B', 'C')],
    rule: rule(mode),
    format: { bestOf: 5, pointsPerGame: 11 },
    advancePerGroup: 2,
  });
const summary = (mode: GroupScoringRuleInput['unfinishedMatchScoring']) => standings(mode).rows.map((r) => [r.entryId, r.rank, r.qualified]);

describe('individual walkover cycle with a nothing-contested head-to-head ratio', () => {
  it('COUNT_PLAYED_ONLY: 0/0 is level with 0/n, so C (0/3) is ahead of A (0/0) by head-to-head points; A no longer qualifies', () => {
    expect(summary('COUNT_PLAYED_ONLY')).toEqual([['B', 1, true], ['C', 2, true], ['A', 3, false]]);
    expect(standings('COUNT_PLAYED_ONLY').rows.every((r) => !r.needsManualTiebreak)).toBe(true);
  });

  it('AWARD_REMAINING_TO_WINNER: no 0/0 can occur; the order is the same as before the policy', () => {
    expect(summary('AWARD_REMAINING_TO_WINNER')).toEqual([['C', 1, true], ['A', 2, true], ['B', 3, false]]);
  });
});
