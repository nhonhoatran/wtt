import type { AdminLiveState } from '@kamito/shared';

/** What the sender does after a failed batch. `retry` keeps the queue; the others drop it (taps are never rebased on a new score). */
export type FlushOutcome =
  | { kind: 'retry' }
  | { kind: 'resync'; state: AdminLiveState | null; notice: string }
  | { kind: 'stop'; state: AdminLiveState | null; notice: string };

export interface FailedCall {
  statusCode: number;
  code: string;
  message: string;
  state?: unknown;
}

const BACKOFF_FIRST_MS = 1000;
const BACKOFF_MAX_MS = 15_000;
const STOP_CODES = new Set(['LIVE_SCORING_OFF', 'LIVE_SCORING_UNSUPPORTED', 'MATCH_STATE_INVALID', 'MATCH_NOT_ASSIGNED']);

/** 1, 2, 4, 8, 15, 15 … seconds. */
export const backoffMs = (failures: number): number => Math.min(BACKOFF_MAX_MS, BACKOFF_FIRST_MS * 2 ** Math.max(0, failures));

/** Only a full state object is trusted: the 409 body is read from a server we do not control byte for byte. */
export function asLiveState(value: unknown): AdminLiveState | null {
  const v = value as Partial<AdminLiveState> | null;
  const ok = typeof v === 'object' && v !== null && Array.isArray(v.games) && typeof v.lastSeq === 'number' && typeof v.version === 'number' && typeof v.format === 'object' && v.format !== null;
  return ok ? (value as AdminLiveState) : null;
}

/** A batch the server never saw (or whose answer was lost) is sent again unchanged: clientKey makes that safe. */
const isTransient = (e: FailedCall): boolean => e.statusCode === 0 || e.statusCode === 401 || e.statusCode === 408 || e.statusCode === 429 || e.statusCode >= 500 || e.code === 'CONCURRENT_UPDATE_RETRY';

export function resyncNotice(code: string, dropped: number): string {
  const lost = dropped > 0 ? ` Đã bỏ ${dropped} điểm chưa gửi.` : '';
  if (code === 'NOTHING_TO_UNDO') return 'Không còn điểm nào để hoàn tác. Nhờ BĐH sửa tỷ số nếu cần.';
  if (code === 'MATCH_ALREADY_DECIDED') return `Trận đã đủ ván thắng.${lost}`;
  return `Tỷ số vừa được thay đổi (BĐH hoặc thiết bị khác), đang hiện tỷ số mới.${lost}`;
}

/** `dropped` is only used for the message; the caller clears the queue for `resync` and `stop`. */
export function planAfterError(error: FailedCall, dropped: number): FlushOutcome {
  if (isTransient(error)) return { kind: 'retry' };
  const state = asLiveState(error.state);
  if (error.statusCode === 403 || error.statusCode === 404 || STOP_CODES.has(error.code)) {
    return { kind: 'stop', state, notice: error.message || 'Không bấm điểm được cho trận này.' };
  }
  return { kind: 'resync', state, notice: resyncNotice(error.code, dropped) };
}
