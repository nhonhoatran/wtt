import type { AdminLiveState } from '@kamito/shared';
import { QUEUE_MAX_ITEMS, type AsyncQueueStorage, type QueuedPoint, type QueueRecord, type QueueScope } from './types';

export const emptyRecord = (): QueueRecord => ({ schema: 1, items: [], sentKeys: [], base: null, pause: null });
export function queueKey(scope: QueueScope): string {
  const origin = new URL(scope.origin).origin;
  if (!scope.userId || !scope.matchId || origin === 'null') throw new Error('Invalid queue scope');
  return `vttf.mobile.umpire.v1:${[origin, scope.userId, scope.matchId].map(encodeURIComponent).join(':')}`;
}
const integer = (v: unknown, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
export function isPoint(value: unknown): value is QueuedPoint {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<QueuedPoint>;
  if (typeof v.clientKey !== 'string' || !/^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(v.clientKey)) return false;
  if (!integer(v.expectedSeq, Number.MAX_SAFE_INTEGER) || !integer(v.gameNo, 15) || v.gameNo === 0) return false;
  return v.action === 'UNDO' || (v.action === 'POINT' && (v.side === 1 || v.side === 2))
    || (v.action === 'SET' && integer(v.score1, 99) && integer(v.score2, 99));
}
export function isLiveState(value: unknown): value is AdminLiveState {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<AdminLiveState>;
  const format = v.format;
  if (!format || !integer(format.bestOf, 15) || format.bestOf < 1 || !integer(format.pointsPerGame, 99)
    || format.pointsPerGame < 1 || !integer(format.winBy, 99) || format.winBy < 1) return false;
  return (v.mode === 'POINT' || v.mode === 'GAME') && typeof v.status === 'string'
    && integer(v.version, Number.MAX_SAFE_INTEGER) && integer(v.lastSeq, Number.MAX_SAFE_INTEGER)
    && typeof v.canEnter === 'boolean' && typeof v.decided === 'boolean'
    && Array.isArray(v.games) && v.games.length <= 15
    && v.games.every((g) => g && integer(g.number, 15) && g.number > 0 && integer(g.score1, 99) && integer(g.score2, 99))
    && Array.isArray(v.recentKeys) && v.recentKeys.length <= 200 && v.recentKeys.every((k) => typeof k === 'string')
    && (v.current === null || Boolean(v.current && integer(v.current.gameNo, 15) && v.current.gameNo > 0
      && integer(v.current.score1, 99) && integer(v.current.score2, 99)));
}
export async function loadRecord(storage: AsyncQueueStorage, key: string): Promise<QueueRecord> {
  const raw = await storage.getItem(key);
  if (raw === null) return emptyRecord();
  const v = JSON.parse(raw) as Partial<QueueRecord> | null;
  if (!v || v.schema !== 1 || !Array.isArray(v.items) || v.items.length > QUEUE_MAX_ITEMS
    || !v.items.every(isPoint) || new Set(v.items.map((i) => i.clientKey)).size !== v.items.length
    || !Array.isArray(v.sentKeys) || !v.sentKeys.every((k) => v.items!.some((i) => i.clientKey === k))
    || (v.base !== null && !isLiveState(v.base))
    || (v.pause !== null && !['conflict', 'finished', 'denied', 'invalid'].includes(v.pause ?? ''))) {
    // Never erase an unreadable record; recovery/discard is an explicit user action.
    throw new Error('Invalid persisted point queue');
  }
  return v as QueueRecord;
}
