import { describe, expect, it } from 'vitest';
import type { GroupMatchInput, GroupScoringRuleInput, TieRubberInput } from './group-match-scoring.js';
import { calculateGroupStandings } from './group-standings-calculator.js';

const ittfTeamRule: GroupScoringRuleInput = {
  pointsWin: 2,
  pointsLoss: 1,
  pointsWalkoverLoss: 0,
  pointsUnfinishedLoss: 0,
  unfinishedMatchScoring: 'COUNT_PLAYED_ONLY',
  awardedGamePoints: null,
  tiebreakers: ['HEAD_TO_HEAD_POINTS', 'HEAD_TO_HEAD_RUBBER_RATIO', 'HEAD_TO_HEAD_GAME_RATIO', 'HEAD_TO_HEAD_POINT_RATIO', 'DRAW_OF_LOTS'],
};
const bestOf5 = { bestOf: 5, pointsPerGame: 11 };

/** A rubber won by `winnerSide`, the loser taking `lost` games (9-11 each) before three 11-5 games. */
function rubber(winnerSide: 1 | 2, lost = 0): TieRubberInput {
  const winnerGame = winnerSide === 1 ? { score1: 11, score2: 5 } : { score1: 5, score2: 11 };
  const loserGame = winnerSide === 1 ? { score1: 9, score2: 11 } : { score1: 11, score2: 9 };
  return { resultType: 'NORMAL', winnerSide, games: [...Array<typeof loserGame>(lost).fill(loserGame), winnerGame, winnerGame, winnerGame] };
}

/** A tie `side1` vs `side2`; `wins1`/`wins2` = rubbers won by each side, every rubber with `lost` games for its loser. */
function tie(side1: string, side2: string, wins1: number, wins2: number, lost = 0): GroupMatchInput {
  const rubbers = [...Array.from({ length: wins1 }, () => rubber(1, lost)), ...Array.from({ length: wins2 }, () => rubber(2, lost))];
  return {
    side1EntryId: side1,
    side2EntryId: side2,
    status: 'OFFICIAL',
    resultType: 'NORMAL',
    winnerSide: wins1 > wins2 ? 1 : 2,
    games: [],
    tie: { rubberCount: 5, rubbers },
  };
}

const beatD = [tie('A', 'D', 3, 0), tie('B', 'D', 3, 0), tie('C', 'D', 3, 0)];
const standings = (matches: GroupMatchInput[]) =>
  calculateGroupStandings({ entryIds: ['A', 'B', 'C', 'D'], matches, rule: ittfTeamRule, format: bestOf5, advancePerGroup: 2 });

describe('team group standings (ITTF order)', () => {
  it('separates three teams level on tie points by the rubbers ratio between them', () => {
    // Cycle A > B > C > A; rubbers between them: A 4/3, B 3/5, C 5/4 (games alone would give C, B, A).
    const { rows } = standings([...beatD, tie('A', 'B', 3, 0, 2), tie('B', 'C', 3, 2), tie('C', 'A', 3, 1)]);
    expect(rows.map((r) => r.entryId)).toEqual(['A', 'C', 'B', 'D']);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(rows.every((r) => !r.needsManualTiebreak)).toBe(true);
    expect(rows.map((r) => r.matchPoints)).toEqual([5, 5, 5, 3]);
    const a = rows.find((r) => r.entryId === 'A');
    expect(a).toMatchObject({ rubbersFor: 7, rubbersAgainst: 3, played: 3, won: 2, lost: 1 });
    expect(rows.find((r) => r.entryId === 'D')).toMatchObject({ rubbersFor: 0, rubbersAgainst: 9 });
  });

  it('separates teams level on rubbers between them by the games ratio between them', () => {
    // Every tie in the cycle is 3-1 (rubbers 4/4 each); games between them: A 15/13, B 14/18, C 19/17.
    const matches = [...beatD, tie('A', 'B', 3, 1, 0), tie('B', 'C', 3, 1, 2), tie('C', 'A', 3, 1, 1)];
    const { rows } = standings(matches);
    expect(rows.map((r) => r.entryId)).toEqual(['A', 'C', 'B', 'D']);
    expect(rows.slice(0, 3).map((r) => [r.rubbersFor, r.rubbersAgainst])).toEqual([[7, 4], [7, 4], [7, 4]]);
    expect(rows.every((r) => !r.needsManualTiebreak)).toBe(true);
    expect(rows.filter((r) => r.qualified).map((r) => r.entryId)).toEqual(['A', 'C']);
  });

  it('individual groups carry zero rubbers', () => {
    const singles: GroupMatchInput = {
      side1EntryId: 'A',
      side2EntryId: 'B',
      status: 'OFFICIAL',
      resultType: 'NORMAL',
      winnerSide: 1,
      games: [1, 2, 3].map(() => ({ score1: 11, score2: 5 })),
    };
    const { rows } = calculateGroupStandings({ entryIds: ['A', 'B'], matches: [singles], rule: ittfTeamRule, format: bestOf5, advancePerGroup: 1 });
    expect(rows.map((r) => [r.entryId, r.rubbersFor, r.rubbersAgainst, r.gamesFor])).toEqual([['A', 0, 0, 3], ['B', 0, 0, 0]]);
  });
});

describe('team tie walkovers under COUNT_PLAYED_ONLY (0/0 = 0, lead-chosen 2026-12-04, owner may veto)', () => {
  const walkover = (winner: string, loser: string): GroupMatchInput => ({
    side1EntryId: winner,
    side2EntryId: loser,
    status: 'OFFICIAL',
    resultType: 'WALKOVER',
    winnerSide: 1,
    games: [],
    tie: { rubberCount: 5, rubbers: [] },
  });
  // A beat B and C beat A by walkover, B beat C 3-0; a walkover loss is worth 1, so all three have 3 points.
  const cycle = [walkover('A', 'B'), walkover('C', 'A'), tie('B', 'C', 3, 0)];
  const run = (mode: GroupScoringRuleInput['unfinishedMatchScoring']) =>
    calculateGroupStandings({
      entryIds: ['A', 'B', 'C'],
      matches: cycle,
      rule: { ...ittfTeamRule, pointsWalkoverLoss: 1, unfinishedMatchScoring: mode, awardedGamePoints: mode === 'AWARD_REMAINING_TO_WINNER' ? 11 : null },
      format: bestOf5,
      advancePerGroup: 2,
    });

  it('a zero-rubber walkover (0/0 between the teams) does not rank above a team that swept 3-0, nor above one that lost 0-3', () => {
    const { rows } = run('COUNT_PLAYED_ONLY');
    expect(rows.map((r) => [r.entryId, r.rank, r.qualified, r.rubbersFor, r.rubbersAgainst])).toEqual([
      ['B', 1, true, 3, 0],
      ['C', 2, true, 0, 3],
      ['A', 3, false, 0, 0],
    ]);
  });

  it('AWARD_REMAINING_TO_WINNER awards each walkover winner the majority of rubbers (no 0/0)', () => {
    const { rows } = run('AWARD_REMAINING_TO_WINNER');
    const byId = Object.fromEntries(rows.map((r) => [r.entryId, r]));
    expect(byId.A).toMatchObject({ rubbersFor: 3, rubbersAgainst: 3 });
    expect(byId.C).toMatchObject({ rubbersFor: 3, rubbersAgainst: 3 });
    expect(byId.B).toMatchObject({ rubbersFor: 3, rubbersAgainst: 3 });
  });
});
