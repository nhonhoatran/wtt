import type { ApiError } from '../../api/http-client';

// Structural check (not instanceof): extensionless imports of the transport do not load under plain Node unit tests.
const isApiError = (error: unknown): error is ApiError =>
  error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number' && 'code' in error && typeof error.code === 'string';

export type AutoScheduleApplyFailure = {
  text: string;
  /** The preview no longer matches the schedule: drop it and make the operator ask for a new one. */
  discardProposal: boolean;
  /** Re-read the schedule/sessions/matches because they changed under the preview. */
  refresh: boolean;
  /** The same preview may be applied again; the screen shows a retry notice, not an error. */
  retry: boolean;
};

const APPLY_FALLBACK = 'Không áp dụng được gợi ý';
const STALE_TEXT = 'Lịch đã thay đổi. Hãy xem gợi ý mới.';
const RETRY_TEXT = 'Hệ thống đang bận, bấm Áp dụng lại sau giây lát. Gợi ý vẫn còn hiệu lực.';

/**
 * AUTO_SCHEDULE_STALE: the fingerprint no longer matches, so the preview is discarded.
 * CONCURRENT_UPDATE_RETRY: another write held the rows for a moment; the preview is untouched and can be applied again.
 * Any other 409 keeps the earlier behaviour (discard the preview and refresh); other failures only show the message.
 */
export function describeApplyFailure(error: unknown): AutoScheduleApplyFailure {
  if (!isApiError(error)) return { text: APPLY_FALLBACK, discardProposal: false, refresh: false, retry: false };
  if (error.code === 'CONCURRENT_UPDATE_RETRY') return { text: RETRY_TEXT, discardProposal: false, refresh: false, retry: true };
  if (error.code === 'AUTO_SCHEDULE_STALE') return { text: error.message || STALE_TEXT, discardProposal: true, refresh: true, retry: false };
  const conflict = error.statusCode === 409;
  return { text: error.message, discardProposal: conflict, refresh: conflict, retry: false };
}
