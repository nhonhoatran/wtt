/**
 * Pure helpers for typing scores on a phone.
 * Kept free of runtime imports from the app so node's test runner can load it.
 */

/** Beyond a game's target a long deuce can run a few points on; a single digit that cannot reach this is done. */
const DEUCE_HEADROOM = 9;
const TWO_DIGITS = 2;
const MAX_SCORE_DIGITS = 3;

/** The winner's points are the target, or two clear of the loser when the loser is close (a deuce). */
export function quickGame(format: { pointsPerGame: number; winBy: number }, winner: 1 | 2, loserPoints: number): { a: string; b: string } {
  const winnerPoints = String(Math.max(format.pointsPerGame, loserPoints + format.winBy));
  const loser = String(loserPoints);
  return winner === 1 ? { a: winnerPoints, b: loser } : { a: loser, b: winnerPoints };
}

/**
 * True when focus may move to the next cell: a "0" (nothing follows it), any two digits (a score of 100 or more is
 * not typed by hand), or a single digit that cannot grow into a plausible score for the game.
 */
export function shouldAdvance(value: string, pointsPerGame: number): boolean {
  if (!/^\d+$/.test(value)) return false;
  if (value === '0' || value.length >= TWO_DIGITS) return true;
  return Number(value) * 10 > pointsPerGame + DEUCE_HEADROOM;
}

/** Only digits, at most three: what a score cell keeps of what was typed. */
export const digitsOnly = (value: string): string => value.replace(/\D/g, '').slice(0, MAX_SCORE_DIGITS);

/** "11-5", "11 5", "11:5" or "11–5" pasted into a cell: both sides of the game; null for anything else. */
export function splitPastedScore(text: string): { a: string; b: string } | null {
  const match = /^\s*(\d{1,3})\s*[-–:/\s]\s*(\d{1,3})\s*$/.exec(text);
  return match ? { a: match[1]!, b: match[2]! } : null;
}
