import { checkGame, gamesToWin, type GameScore, type ScoreFormat } from '@kamito/competition-engine';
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
