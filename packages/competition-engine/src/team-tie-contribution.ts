import { tieMajority } from '@kamito/shared';
import type { GroupScoringRuleInput, MatchFormatInput, MatchResultType, TieInput } from './group-match-scoring.js';
import { checkGame } from './match-score-validator.js';

const DEFAULT_WIN_BY = 2;

export interface GameTotals {
  games1: number;
  games2: number;
  points1: number;
  points2: number;
}

export interface TieTotals extends GameTotals {
  rubbers1: number;
  rubbers2: number;
}

/** Games won and points scored by each side of one match (or rubber). */
export function countGames(
  games: readonly { score1: number; score2: number }[],
  resultType: MatchResultType,
  format: MatchFormatInput,
): GameTotals {
  const totals: GameTotals = { games1: 0, games2: 0, points1: 0, points2: 0 };
  const scoreFormat = { bestOf: format.bestOf, pointsPerGame: format.pointsPerGame, winBy: format.winBy ?? DEFAULT_WIN_BY };
  games.forEach((game, index) => {
    totals.points1 += game.score1;
    totals.points2 += game.score2;
    // An unfinished last game of a retired/disqualified match is not a game won, matching validateMatchScore.
    const isLast = index === games.length - 1;
    if (resultType !== 'NORMAL' && isLast && checkGame(game, scoreFormat, index + 1)) return;
    if (game.score1 > game.score2) totals.games1++;
    else if (game.score2 > game.score1) totals.games2++;
  });
  return totals;
}

/** AWARD_REMAINING_TO_WINNER: an unfinished match (or rubber) gives its winner the games still needed. */
export function awardRemainingGames(
  totals: GameTotals,
  winnerSide: 1 | 2,
  resultType: MatchResultType,
  rule: GroupScoringRuleInput,
  format: MatchFormatInput,
): GameTotals {
  if (resultType === 'NORMAL' || rule.unfinishedMatchScoring !== 'AWARD_REMAINING_TO_WINNER') return totals;
  const needed = Math.floor(format.bestOf / 2) + 1;
  const remaining = Math.max(0, needed - (winnerSide === 1 ? totals.games1 : totals.games2));
  const awardedPoints = remaining * (rule.awardedGamePoints ?? format.pointsPerGame);
  return winnerSide === 1
    ? { ...totals, games1: totals.games1 + remaining, points1: totals.points1 + awardedPoints }
    : { ...totals, games2: totals.games2 + remaining, points2: totals.points2 + awardedPoints };
}

function add(target: TieTotals, part: GameTotals): void {
  target.games1 += part.games1;
  target.games2 += part.games2;
  target.points1 += part.points1;
  target.points2 += part.points2;
}

/**
 * A team tie's contribution, summed over its official rubbers (played under `format`). A tie decided
 * off the table (walkover/retired/disqualified) gives its winner, under AWARD_REMAINING_TO_WINNER,
 * the rubbers missing to a majority, each as a walkover rubber.
 */
export function scoreTie(
  tie: TieInput,
  winnerSide: 1 | 2,
  resultType: MatchResultType,
  rule: GroupScoringRuleInput,
  format: MatchFormatInput,
): TieTotals {
  const totals: TieTotals = { rubbers1: 0, rubbers2: 0, games1: 0, games2: 0, points1: 0, points2: 0 };
  for (const rubber of tie.rubbers) {
    if (rubber.winnerSide === 1) totals.rubbers1++;
    else totals.rubbers2++;
    add(totals, awardRemainingGames(countGames(rubber.games, rubber.resultType, format), rubber.winnerSide, rubber.resultType, rule, format));
  }
  if (resultType !== 'NORMAL' && rule.unfinishedMatchScoring === 'AWARD_REMAINING_TO_WINNER') {
    const missing = Math.max(0, tieMajority(tie.rubberCount) - (winnerSide === 1 ? totals.rubbers1 : totals.rubbers2));
    const walkoverRubber = awardRemainingGames({ games1: 0, games2: 0, points1: 0, points2: 0 }, winnerSide, 'WALKOVER', rule, format);
    for (let i = 0; i < missing; i++) {
      if (winnerSide === 1) totals.rubbers1++;
      else totals.rubbers2++;
      add(totals, walkoverRubber);
    }
  }
  return totals;
}
