import type { AdminLiveState } from '@kamito/shared';
import type { QueuedPoint } from './live-point-queue-storage.ts';

/**
 * What the sender does after a failed batch. `retry` keeps the queue; `hold` keeps it too but pauses sending until the match is
 * unlocked (the umpire sends or discards it); `trim` keeps the taps before the refused item;
 * `resync` and `stop` drop the queue (taps are never rebased onto a new score). `stop` also ends sending for this page.
 */
export type FlushOutcome =
  | { kind: 'retry' }
  | { kind: 'hold'; state: AdminLiveState | null }
  | { kind: 'trim'; keep: number; notice: string }
  | { kind: 'resync'; state: AdminLiveState | null; notice: string }
  | { kind: 'stop'; state: AdminLiveState | null; notice: string };

export interface FailedCall {
  statusCode: number;
  code: string;
  message: string;
  state?: unknown;
  /** `issues[0].game` of a SCORE_INVALID answer: the game the server refused. */
  issueGame?: number;
  retryAfterSeconds?: number;
}

const BACKOFF_FIRST_MS = 1000;
const BACKOFF_MAX_MS = 15_000;
const STOP_CODES = new Set(['LIVE_SCORING_OFF', 'LIVE_SCORING_UNSUPPORTED', 'MATCH_STATE_INVALID', 'MATCH_NOT_ASSIGNED']);

/** 1, 2, 4, 8, 15, 15 … seconds. */
export const backoffMs = (failures: number): number => Math.min(BACKOFF_MAX_MS, BACKOFF_FIRST_MS * 2 ** Math.max(0, failures));

/** Wait before the next send: the back-off, never sooner than a server `Retry-After`. */
export const retryDelayMs = (failures: number, retryAfterSeconds?: number): number => Math.max(backoffMs(failures), (retryAfterSeconds ?? 0) * 1000);

/** A read of the match the phone is not allowed to see any more ends the page's sending. Only the app's own 404 counts: a proxy or deploy 404 passes. */
export const isStopStatus = (statusCode: number, code?: string): boolean => statusCode === 403 || (statusCode === 404 && code === 'MATCH_NOT_FOUND');

/** Only a full state object is trusted: the 409 body is read from a server we do not control byte for byte. */
export function asLiveState(value: unknown): AdminLiveState | null {
  const v = value as Partial<AdminLiveState> | null;
  const ok = typeof v === 'object' && v !== null && Array.isArray(v.games) && typeof v.lastSeq === 'number' && typeof v.version === 'number' && typeof v.format === 'object' && v.format !== null;
  return ok ? (value as AdminLiveState) : null;
}

/** An answer that is behind what the phone already applied (a slow GET passing a POST) must not replace it. */
export const isOlder = (next: Pick<AdminLiveState, 'lastSeq' | 'version'>, current: Pick<AdminLiveState, 'lastSeq' | 'version'> | null): boolean =>
  current !== null && (next.lastSeq < current.lastSeq || (next.lastSeq === current.lastSeq && next.version < current.version));

/** A batch the server never saw (or whose answer was lost) is sent again unchanged: clientKey makes that safe. */
const isTransient = (e: FailedCall): boolean => e.statusCode === 0 || e.statusCode === 401 || e.statusCode === 408 || e.statusCode === 429 || (e.statusCode === 404 && e.code !== 'MATCH_NOT_FOUND') || e.statusCode >= 500 || e.code === 'CONCURRENT_UPDATE_RETRY';

export function resyncNotice(code: string, dropped: number): string {
  const lost = dropped > 0 ? ` Đã bỏ ${dropped} điểm chưa gửi.` : '';
  if (code === 'NOTHING_TO_UNDO') return 'Không còn điểm nào để hoàn tác. Nhờ BĐH sửa tỷ số nếu cần.';
  if (code === 'MATCH_ALREADY_DECIDED') return `Trận đã đủ ván thắng.${lost}`;
  if (code === 'MATCH_FINISHED') return `Trận đã được báo kết thúc, không ghi thêm điểm.${lost}`;
  return `Tỷ số vừa được thay đổi (BĐH hoặc thiết bị khác), đang hiện tỷ số mới.${lost}`;
}

/** `queue` is the whole queue; `batchKeys` are the clientKeys of the failed request (the queue may have been pruned while it was in flight). */
export function planAfterError(error: FailedCall, queue: readonly QueuedPoint[], batchKeys: ReadonlySet<string>): FlushOutcome {
  if (isTransient(error)) return { kind: 'retry' };
  const state = asLiveState(error.state);
  if (isStopStatus(error.statusCode, error.code) || STOP_CODES.has(error.code)) return { kind: 'stop', state, notice: error.message || 'Không bấm điểm được cho trận này.' };
  // "Kết thúc trận" with the lock on: the taps are not lost, they wait on the phone until the finish is cancelled (then they go out in order) or the umpire discards them.
  if (error.code === 'MATCH_FINISHED') return { kind: 'hold', state };
  if (error.code === 'SCORE_INVALID' || error.statusCode === 400 || error.statusCode === 422) {
    // A refused edit-game (in this request, and the game the server named): the taps before it are fine, it and everything built on it are dropped.
    // A 422 caused by a POINT (a game that cannot end that way) names no SET of the batch, so it resyncs.
    const bad = queue.findIndex((item) => batchKeys.has(item.clientKey) && item.action === 'SET' && (error.issueGame === undefined || item.gameNo === error.issueGame));
    if (bad >= 0) return { kind: 'trim', keep: bad, notice: `Tỷ số sửa bị từ chối: ${error.message}. Đã bỏ ${queue.length - bad} thao tác từ chỗ đó.` };
  }
  return { kind: 'resync', state, notice: resyncNotice(error.code, queue.length) };
}
