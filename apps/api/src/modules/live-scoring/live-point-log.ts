import type { PointLogEntry } from '@kamito/competition-engine';
import type { Prisma } from '@kamito/db';
import { LIVE_POINT_MAX_GAME_NO } from '@kamito/shared';

type Tx = Prisma.TransactionClient;

/** Prefix of the idempotency key of rows the desk wrote (a device key is a uuid, so the two never meet). */
export const DESK_KEY_PREFIX = 'desk:';

export interface LoggedPoint extends PointLogEntry {
  clientKey: string;
}

/** The whole log of a match in seq order; ~80 rows per match, so one read per write is cheap. */
export async function loadPointLog(tx: Tx, matchId: string): Promise<LoggedPoint[]> {
  const rows = await tx.matchPoint.findMany({
    where: { matchId },
    orderBy: { seq: 'asc' },
    select: { seq: true, gameNo: true, kind: true, side: true, score1: true, score2: true, clientKey: true, undoneAt: true },
  });
  return rows.map(({ undoneAt, ...row }) => ({ ...row, undone: undoneAt !== null }));
}

export interface NewPoint {
  gameNo: number;
  kind: 'POINT' | 'UNDO' | 'SET';
  side?: number;
  score1?: number;
  score2?: number;
  targetSeq?: number;
  clientKey: string;
  createdById: string | null;
}

/** Appends one row at `seq` (the caller holds the match lock, so seq is gap-free). */
export async function insertPoint(tx: Tx, matchId: string, seq: number, point: NewPoint): Promise<LoggedPoint> {
  const row = await tx.matchPoint.create({ data: { matchId, seq, ...point } });
  return { seq, gameNo: row.gameNo, kind: row.kind, side: row.side, score1: row.score1, score2: row.score2, clientKey: row.clientKey, undone: false };
}

/** Cancels the live row `seq` (it stays in the log, only marked). */
export async function markUndone(tx: Tx, matchId: string, seq: number): Promise<void> {
  await tx.matchPoint.update({ where: { matchId_seq: { matchId, seq } }, data: { undoneAt: new Date() } });
}

/** The row an UNDO would cancel: the latest live POINT or SET; null when there is none or it is a desk SET (the desk baseline). */
export function undoTarget(log: readonly LoggedPoint[]): LoggedPoint | null {
  const last = [...log].reverse().find((e) => !e.undone && e.kind !== 'UNDO');
  return last && !last.clientKey.startsWith(DESK_KEY_PREFIX) ? last : null;
}

/** Appends a desk SET (current game and score) so the phones' next send is a seq conflict. */
export async function appendDeskSet(tx: Tx, matchId: string, gameNo: number, score1: number, score2: number, actorId: string | null): Promise<void> {
  const last = await tx.matchPoint.aggregate({ where: { matchId }, _max: { seq: true } });
  await tx.matchPoint.create({
    data: {
      matchId,
      seq: (last._max.seq ?? 0) + 1,
      gameNo: Math.min(gameNo, LIVE_POINT_MAX_GAME_NO),
      kind: 'SET',
      score1,
      score2,
      clientKey: `${DESK_KEY_PREFIX}${crypto.randomUUID()}`,
      createdById: actorId,
    },
  });
}
