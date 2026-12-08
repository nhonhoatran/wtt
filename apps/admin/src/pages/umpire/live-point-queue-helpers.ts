import { ApiError } from '../../api/http-client';
import type { FailedCall } from './live-point-flush-plan';
import { QUEUE_MAX_ITEMS, type QueueStorage } from './live-point-queue-storage';

export const OFFLINE_UNDO_NOTICE = 'Cần có mạng để hoàn tác điểm đã gửi. Điểm chưa gửi vẫn hoàn tác được.';
export const HELD_UNDO_NOTICE = 'Trận đang bị khóa nên chưa hoàn tác được điểm đã gửi. Bấm "Hủy kết thúc" trước.';

export const storage = (): QueueStorage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

export const extraOf = (stopped: boolean, queued: number) => (stopped ? 'stopped' : queued >= QUEUE_MAX_ITEMS ? 'queue-full' : null);

const issueGameOf = (error: ApiError): number | undefined => {
  const game = (error.issues?.[0] as { game?: unknown } | undefined)?.game;
  return typeof game === 'number' ? game : undefined;
};

export const failedCall = (error: unknown): FailedCall =>
  error instanceof ApiError
    ? { statusCode: error.statusCode, code: error.code, message: error.message, state: error.state, issueGame: issueGameOf(error), retryAfterSeconds: error.retryAfterSeconds }
    : { statusCode: 0, code: 'NETWORK_ERROR', message: 'Không kết nối được máy chủ.' };
