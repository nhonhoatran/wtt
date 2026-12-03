import { describe, expect, it } from 'vitest';
import { scoreMatch, type GroupMatchInput, type GroupScoringRuleInput, type TieRubberInput } from './group-match-scoring.js';
import { countGames, scoreTie } from './team-tie-contribution.js';

const rule: GroupScoringRuleInput = {
  pointsWin: 2,
  pointsLoss: 1,
  pointsWalkoverLoss: 0,
  pointsUnfinishedLoss: 0,
  unfinishedMatchScoring: 'COUNT_PLAYED_ONLY',
  awardedGamePoints: null,
  tiebreakers: ['HEAD_TO_HEAD_POINTS'],
};
const award: GroupScoringRuleInput = { ...rule, unfinishedMatchScoring: 'AWARD_REMAINING_TO_WINNER' };
const bestOf5 = { bestOf: 5, pointsPerGame: 11 };
const games = (...scores: [number, number][]) => scores.map(([score1, score2]) => ({ score1, score2 }));
const normal = (winnerSide: 1 | 2, list: TieRubberInput['games']): TieRubberInput => ({ resultType: 'NORMAL', winnerSide, games: list });
const walkover = (winnerSide: 1 | 2): TieRubberInput => ({ resultType: 'WALKOVER', winnerSide, games: [] });

// 3-1 tie: rubbers 3-0, 1-3, 3-2, 3-1.
const threeOne: TieRubberInput[] = [
  normal(1, games([11, 5], [11, 5], [11, 5])),
  normal(2, games([11, 9], [9, 11], [9, 11], [9, 11])),
  normal(1, games([11, 8], [11, 8], [8, 11], [8, 11], [11, 9])),
  normal(1, games([11, 7], [7, 11], [11, 7], [11, 7])),
];
const tieMatch = (over: Partial<GroupMatchInput>): GroupMatchInput => ({
  side1EntryId: 'A',
  side2EntryId: 'B',
  status: 'OFFICIAL',
  resultType: 'NORMAL',
  winnerSide: 1,
  games: [],
  ...over,
});

describe('countGames', () => {
  it('counts games and points; an unfinished last game of a retired rubber is not won', () => {
    expect(countGames(games([11, 5], [9, 11]), 'NORMAL', bestOf5)).toEqual({ games1: 1, games2: 1, points1: 20, points2: 16 });
    expect(countGames(games([11, 3], [3, 7]), 'RETIRED', bestOf5)).toEqual({ games1: 1, games2: 0, points1: 14, points2: 10 });
  });
});

describe('scoreTie', () => {
  it('sums rubbers, games and points over the rubbers of a 3-1 tie', () => {
    const t = scoreTie({ rubberCount: 5, rubbers: threeOne }, 1, 'NORMAL', rule, bestOf5);
    expect(t).toEqual({ rubbers1: 3, rubbers2: 1, games1: 10, games2: 6, points1: 160, points2: 136 });
  });

  it('a rubber walkover counts the rubber; its games only under AWARD_REMAINING_TO_WINNER', () => {
    const rubbers = [threeOne[0] as TieRubberInput, walkover(1), threeOne[2] as TieRubberInput];
    const played = scoreTie({ rubberCount: 5, rubbers }, 1, 'NORMAL', rule, bestOf5);
    expect(played).toEqual({ rubbers1: 3, rubbers2: 0, games1: 6, games2: 2, points1: 82, points2: 62 });
    const awarded = scoreTie({ rubberCount: 5, rubbers }, 1, 'NORMAL', award, bestOf5);
    expect(awarded).toEqual({ rubbers1: 3, rubbers2: 0, games1: 9, games2: 2, points1: 115, points2: 62 });
    const custom = scoreTie({ rubberCount: 5, rubbers: [walkover(2)] }, 2, 'NORMAL', { ...award, awardedGamePoints: 5 }, bestOf5);
    expect(custom).toMatchObject({ rubbers2: 1, games2: 3, points2: 15 });
  });

  it('a tie walkover awards the winner the majority of rubbers only under AWARD_REMAINING_TO_WINNER', () => {
    expect(scoreTie({ rubberCount: 5, rubbers: [] }, 2, 'WALKOVER', award, bestOf5)).toEqual({
      rubbers1: 0, rubbers2: 3, games1: 0, games2: 9, points1: 0, points2: 99,
    });
    expect(scoreTie({ rubberCount: 5, rubbers: [] }, 2, 'WALKOVER', rule, bestOf5)).toEqual({
      rubbers1: 0, rubbers2: 0, games1: 0, games2: 0, points1: 0, points2: 0,
    });
  });

  it('a tie retired after rubbers were played awards only the missing rubbers', () => {
    const rubbers = [normal(2, games([5, 11], [5, 11], [5, 11])), normal(1, games([11, 5], [11, 5], [11, 5]))];
    const t = scoreTie({ rubberCount: 3, rubbers }, 2, 'RETIRED', award, bestOf5);
    expect(t).toEqual({ rubbers1: 1, rubbers2: 2, games1: 3, games2: 6, points1: 48, points2: 81 });
  });
});

describe('scoreMatch with a tie', () => {
  it('uses the rubbers for games, points and rubbers; tie points from the rule', () => {
    const c = scoreMatch(tieMatch({ tie: { rubberCount: 5, rubbers: threeOne } }), rule, bestOf5);
    expect(c).toMatchObject({ winner: 'A', rubbers1: 3, rubbers2: 1, games1: 10, games2: 6, points1: 160, points2: 136, matchPoints1: 2, matchPoints2: 1 });
  });

  it('a tie walkover gives the loser pointsWalkoverLoss', () => {
    const c = scoreMatch(tieMatch({ resultType: 'WALKOVER', winnerSide: 2, tie: { rubberCount: 5, rubbers: [] } }), award, bestOf5);
    expect(c).toMatchObject({ rubbers1: 0, rubbers2: 3, games2: 9, matchPoints1: 0, matchPoints2: 2 });
  });

  it('an individual match has no rubbers', () => {
    const c = scoreMatch(tieMatch({ games: games([11, 5], [11, 5], [11, 5]) }), rule, bestOf5);
    expect(c).toMatchObject({ rubbers1: 0, rubbers2: 0, games1: 3, points1: 33 });
  });
});
