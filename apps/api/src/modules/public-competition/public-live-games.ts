import { checkGame, gamesToWin, type GameScore, type ScoreFormat } from '@kamito/competition-engine';
import { TEAM_TIE_FORMATS, tieScore, type TeamTieFormat, type TeamTieFormatCode, type TieRubberRow } from '@kamito/shared';
import { pickMatchFormat } from '../draws/round-format-view.js';

/** Format columns read for computation only; never serialized. */
export const PUBLIC_FORMAT_SELECT = { select: { bestOf: true, pointsPerGame: true, winBy: true } } as const;

export type PublicMatchFormatRows = {
  round: { matchFormat: ScoreFormat | null };
  draw: { matchFormat: ScoreFormat | null };
  subEvent: { matchFormat: ScoreFormat };
};

export const publicMatchFormat = (m: PublicMatchFormatRows): ScoreFormat => pickMatchFormat(m.round, m.draw, m.subEvent);

/**
 * OFFICIAL and SCHEDULED: stored values (a withdrawal walkover keeps null).
 * LIVE: finished legal games won so far (0 before the first finished game); the last saved game may still be in play.
 */
export function publicGameTotals(
  m: { status: string; games1: number | null; games2: number | null; games: readonly GameScore[] },
  format: ScoreFormat,
): { games1: number | null; games2: number | null } {
  if (m.status !== 'LIVE') return { games1: m.games1, games2: m.games2 };
  const need = gamesToWin(format);
  const won = { 1: 0, 2: 0 };
  m.games.forEach((g, i) => {
    if (won[1] >= need || won[2] >= need) return;
    if (checkGame(g, format, i + 1) === null) won[g.score1 > g.score2 ? 1 : 2] += 1;
  });
  return { games1: won[1], games2: won[2] };
}

/** Preset of a TEAM sub-event; null for singles, doubles or an unknown stored code. */
export const tieFormatOf = (code: string | null | undefined): TeamTieFormat | null =>
  code && Object.hasOwn(TEAM_TIE_FORMATS, code) ? TEAM_TIE_FORMATS[code as TeamTieFormatCode] : null;

/** Official rubbers of a tie, read for its live score only (publicMatchTotals); never serialized. Empty for other matches. No relation filter on the tie status: it would run as a separate statement and could straddle the commit that makes the tie OFFICIAL. */
export const PUBLIC_TIE_RUBBERS_SELECT = { where: { status: 'OFFICIAL' }, select: { number: true, status: true, winnerSide: true } } as const;

/** A tie has no Game rows: while LIVE its score is the rubbers won so far; otherwise as publicGameTotals (stored values). */
export function publicMatchTotals(
  m: Parameters<typeof publicGameTotals>[0] & { teamRubbers: readonly TieRubberRow[] },
  format: ScoreFormat,
  teamFormat: string | null | undefined,
): { games1: number | null; games2: number | null } {
  const tie = tieFormatOf(teamFormat);
  if (!tie || m.status !== 'LIVE') return publicGameTotals(m, format);
  const { score1, score2 } = tieScore(m.teamRubbers, tie.rubbers.length);
  return { games1: score1, games2: score2 };
}
