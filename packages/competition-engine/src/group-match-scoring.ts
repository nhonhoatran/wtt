import { isPlayedMatch, type TiebreakCriterion } from '@kamito/shared';
import { awardRemainingGames, countGames, scoreTie } from './team-tie-contribution.js';
import { DrawParamsError } from './types.js';

export type MatchResultType = 'NORMAL' | 'WALKOVER' | 'RETIRED' | 'DISQUALIFIED' | 'BYE';

/** Mirrors the Prisma GroupScoringRule row. */
export interface GroupScoringRuleInput {
  pointsWin: number;
  pointsLoss: number;
  pointsWalkoverLoss: number;
  pointsUnfinishedLoss: number;
  /** Loser's points for DISQUALIFIED; null/absent = pointsUnfinishedLoss. */
  pointsDisqualifiedLoss?: number | null;
  /** Order a tie no criterion separates by a seeded lot (needs DRAW_OF_LOTS in tiebreakers). */
  autoDrawLots?: boolean;
  unfinishedMatchScoring: 'COUNT_PLAYED_ONLY' | 'AWARD_REMAINING_TO_WINNER';
  /** Points per awarded game; null falls back to the match format's pointsPerGame. */
  awardedGamePoints: number | null;
  tiebreakers: readonly TiebreakCriterion[];
}

export interface MatchFormatInput {
  bestOf: number;
  pointsPerGame: number;
  winBy?: number;
}

/** One official rubber of a team tie. */
export interface TieRubberInput {
  resultType: 'NORMAL' | 'WALKOVER' | 'RETIRED';
  winnerSide: 1 | 2;
  games: readonly { score1: number; score2: number }[];
}

export interface TieInput {
  rubberCount: number;
  rubbers: readonly TieRubberInput[];
}

export interface GroupMatchInput {
  side1EntryId: string;
  side2EntryId: string;
  status: 'SCHEDULED' | 'LIVE' | 'OFFICIAL';
  resultType?: MatchResultType | null;
  winnerSide?: 1 | 2 | null;
  /** Excluded from the table (withdrawal policy VOID_ALL_RESULTS). */
  isVoided?: boolean;
  /** Format this match is played under (round, draw or sub-event); falls back to the standings input's `format`. */
  format?: MatchFormatInput;
  games: readonly { score1: number; score2: number }[];
  /** Team tie: its OFFICIAL rubbers (format = this match's format, i.e. the rubber format); `games` is then ignored. */
  tie?: TieInput;
}

export interface MatchContribution {
  entry1: string;
  entry2: string;
  winner: string;
  games1: number;
  games2: number;
  points1: number;
  points2: number;
  matchPoints1: number;
  matchPoints2: number;
  /** Rubbers won by each side of a team tie; 0 for individual matches. */
  rubbers1: number;
  rubbers2: number;
}

export function isCountedGroupMatch(match: GroupMatchInput): boolean {
  return isPlayedMatch(match);
}

export function scoreMatch(match: GroupMatchInput, rule: GroupScoringRuleInput, defaultFormat: MatchFormatInput): MatchContribution {
  const format = match.format ?? defaultFormat;
  if (match.winnerSide !== 1 && match.winnerSide !== 2) {
    throw new DrawParamsError('INVALID_MATCH_DATA', `Official match ${match.side1EntryId} vs ${match.side2EntryId} has no winner`);
  }
  const winnerSide = match.winnerSide;
  const resultType = match.resultType ?? 'NORMAL';
  const totals = match.tie
    ? scoreTie(match.tie, winnerSide, resultType, rule, format)
    : { ...awardRemainingGames(countGames(match.games, resultType, format), winnerSide, resultType, rule, format), rubbers1: 0, rubbers2: 0 };

  const loserPoints =
    resultType === 'WALKOVER'
      ? rule.pointsWalkoverLoss
      : resultType === 'NORMAL'
        ? rule.pointsLoss
        : resultType === 'DISQUALIFIED' && rule.pointsDisqualifiedLoss != null
          ? rule.pointsDisqualifiedLoss
          : rule.pointsUnfinishedLoss;
  return {
    entry1: match.side1EntryId,
    entry2: match.side2EntryId,
    winner: winnerSide === 1 ? match.side1EntryId : match.side2EntryId,
    ...totals,
    matchPoints1: winnerSide === 1 ? rule.pointsWin : loserPoints,
    matchPoints2: winnerSide === 2 ? rule.pointsWin : loserPoints,
  };
}
