import { ApiError } from '../../api/http-client';
import type { FailedCall } from './live-point-flush-plan';
import { QUEUE_MAX_ITEMS, type QueueStorage } from './live-point-queue-storage';


export const storage = (): QueueStorage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

export const extraOf = (stopped: boolean, queued: number) => (stopped ? 'stopped' : queued >= QUEUE_MAX_ITEMS ? 'queue-full' : null);

export const failedCall = (error: unknown): FailedCall =>
  error instanceof ApiError
    ? { statusCode: error.statusCode, code: error.code, message: error.message, state: error.state, retryAfterSeconds: error.retryAfterSeconds }
    : { statusCode: 0, code: 'NETWORK_ERROR', message: 'Không kết nối được máy chủ.' };
