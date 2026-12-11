import type { AdminLiveState } from '@kamito/shared';
import type { QueueRecord, QueueFailure, QueuePause } from './types';
import { isLiveState } from './storage';

export const isOlder = (next: AdminLiveState, current: AdminLiveState | null) => current !== null
  && (next.lastSeq < current.lastSeq || (next.lastSeq === current.lastSeq && next.version < current.version));

/** Acknowledge matching keys, then require the original next seq. Never rebase queued operations. */
export function reconcile(record: QueueRecord, state: AdminLiveState, ackKeys: readonly string[] = []): QueueRecord {
  if (isOlder(state, record.base)) return record;
  const known = new Set([...state.recentKeys, ...ackKeys]);
  const items = record.items.filter((item) => !known.has(item.clientKey));
  const keys = new Set(items.map((item) => item.clientKey));
  let pause = record.pause;
  if (items.length === 0) pause = null;
  else if (items[0]!.expectedSeq !== state.lastSeq) pause = 'conflict';
  else if (pause !== 'conflict' && pause !== 'invalid' && pause !== 'denied') {
    if (!state.canEnter || state.mode !== 'POINT' || state.status === 'OFFICIAL') pause = 'denied';
    else if (state.lockedAfterFinish && state.finishedAt && !state.decided) pause = 'finished';
    else pause = null;
  }
  return { ...record, items, sentKeys: record.sentKeys.filter((key) => keys.has(key)), base: state, pause };
}
export function failureOf(error: unknown): Required<Pick<QueueFailure, 'statusCode' | 'code'>> & QueueFailure {
  const e = error && typeof error === 'object' ? error as QueueFailure : {};
  return { ...e, statusCode: e.statusCode ?? e.status ?? 0, code: e.code ?? 'NETWORK_ERROR' };
}
export function failurePause(error: ReturnType<typeof failureOf>): QueuePause | null {
  if (error.code === 'MATCH_FINISHED') return 'finished';
  if (error.statusCode === 403 || (error.statusCode === 404 && error.code === 'MATCH_NOT_FOUND')
    || ['MATCH_NOT_ASSIGNED', 'LIVE_SCORING_OFF', 'LIVE_SCORING_UNSUPPORTED', 'MATCH_STATE_INVALID'].includes(error.code)) return 'denied';
  if (error.statusCode === 409 && error.code !== 'CONCURRENT_UPDATE_RETRY') return 'conflict';
  if (error.statusCode === 400 || error.statusCode === 422) return 'invalid';
  if (error.statusCode >= 400 && error.statusCode < 500
    && ![401, 404, 408, 409, 429].includes(error.statusCode)) return 'invalid';
  return null;
}
export function errorState(error: ReturnType<typeof failureOf>): AdminLiveState | null {
  return isLiveState(error.state) ? error.state : null;
}
export function retryDelay(failures: number, error: ReturnType<typeof failureOf>): number {
  return Math.max(Math.min(15_000, 1_000 * 2 ** Math.min(failures, 4)),
    Math.max(0, error.retryAfterMs ?? (error.retryAfterSeconds ?? 0) * 1000));
}
