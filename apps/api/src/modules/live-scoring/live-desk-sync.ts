import { currentGameOf, finishedGames, type GameScore, type ScoreFormat } from '@kamito/competition-engine';
import type { Prisma } from '@kamito/db';
import { appendDeskSet } from './live-point-log.js';

type Tx = Prisma.TransactionClient;

async function isPointMode(tx: Tx, matchId: string): Promise<boolean> {
  const row = await tx.match.findUnique({ where: { id: matchId }, select: { event: { select: { liveScoringMode: true } } } });
  return row?.event.liveScoringMode === 'POINT';
}

/**
 * A desk write replaced the saved games of a POINT-mode match: the log gets a SET with the game now in play
 * (the desk's partial game or 0-0), so a phone still sending from the old seq gets a conflict and resyncs. No-op in GAME mode.
 */
export async function appendDeskSync(tx: Tx, matchId: string, games: readonly GameScore[], format: ScoreFormat, actorId: string): Promise<void> {
  if (!(await isPointMode(tx, matchId))) return;
  const current = currentGameOf(games, format);
  if (current) await appendDeskSet(tx, matchId, current.gameNo, current.score1, current.score2, actorId);
  else await appendDeskSet(tx, matchId, finishedGames(games, format).length + 1, 0, 0, actorId);
}

/** The match lost all its games (un-start, reset by a reopen): the game in play is game 1 at 0-0. No-op in GAME mode. */
export async function appendDeskReset(tx: Tx, matchId: string, actorId: string): Promise<void> {
  if (await isPointMode(tx, matchId)) await appendDeskSet(tx, matchId, 1, 0, 0, actorId);
}
