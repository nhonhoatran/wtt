import { decided, type GameScore, type ScoreFormat } from '@kamito/competition-engine';

/**
 * `Match.finishedAt` change that goes with a progress write: the deciding game stamps the real end of play (kept when already
 * stamped, e.g. by "Kết thúc trận"); a write that takes the decision back (undo, desk correction) clears it again.
 * A match that was never decided is left alone, so a manual finish at 1-1 survives a later save.
 * A trailing game still in play does not count (`decided` looks at finished games only).
 */
export function finishedAtChange(current: Date | null, gamesBefore: readonly GameScore[], gamesAfter: readonly GameScore[], format: ScoreFormat, now: Date): { finishedAt?: Date | null } {
  const isDecided = decided(gamesAfter, format).decided;
  if (isDecided && current === null) return { finishedAt: now };
  if (!isDecided && current !== null && decided(gamesBefore, format).decided) return { finishedAt: null };
  return {};
}
