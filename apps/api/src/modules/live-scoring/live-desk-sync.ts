import { currentGameOf, finishedGames, liveGameState, type GameScore, type ScoreFormat } from '@kamito/competition-engine';
import type { Prisma } from '@kamito/db';
import { readLiveScoringMode } from './live-scoring-mode.js';
import { appendDeskSet, loadPointLog } from './live-point-log.js';

type Tx = Prisma.TransactionClient;

async function isPointMode(tx: Tx, matchId: string): Promise<boolean> {
  const row = await tx.match.findUnique({ where: { id: matchId }, select: { eventId: true } });
  return row !== null && (await readLiveScoringMode(tx, row.eventId)) === 'POINT';
}

/**
 * A desk write replaced the saved games of a POINT-mode match: the log gets a SET with the game now in play, so a phone
 * still sending from the old seq gets a conflict and resyncs. The desk wins only on what it touched: its partial game
 * (or 0-0 after a trim) is used, but when it sent no partial for the game in play and the log has an unfinished score
 * for that game, that score is kept (a correction to an earlier game does not wipe the rally). No-op in GAME mode.
 */
export async function appendDeskSync(tx: Tx, matchId: string, games: readonly GameScore[], format: ScoreFormat, actorId: string): Promise<void> {
  if (!(await isPointMode(tx, matchId))) return;
  const current = currentGameOf(games, format);
  if (!current) return appendDeskSet(tx, matchId, finishedGames(games, format).length + 1, 0, 0, actorId);
  const sentPartial = games.length > current.gameNo - 1;
  if (sentPartial) return appendDeskSet(tx, matchId, current.gameNo, current.score1, current.score2, actorId);
  const kept = liveGameState(await loadPointLog(tx, matchId), current.gameNo, format);
  if (kept.gameOver) return appendDeskSet(tx, matchId, current.gameNo, 0, 0, actorId);
  await appendDeskSet(tx, matchId, current.gameNo, kept.score1, kept.score2, actorId);
}

/** The match lost all its games (un-start, reset by a reopen): the game in play is game 1 at 0-0. No-op in GAME mode. */
export async function appendDeskReset(tx: Tx, matchId: string, actorId: string): Promise<void> {
  if (await isPointMode(tx, matchId)) await appendDeskSet(tx, matchId, 1, 0, 0, actorId);
}
