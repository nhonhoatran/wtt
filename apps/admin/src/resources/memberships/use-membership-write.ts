import { apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { bulkResultText, MEMBERSHIP_ERROR_MESSAGES } from './membership-labels';

export type MembershipWrite =
  | { path: 'paid'; body: { playerId: string; year: number; paidAt?: string } }
  | { path: 'waive'; body: { playerId: string; year: number; note: string } }
  | { path: 'undo'; body: { playerId: string; year: number } }
  | { path: 'cancel-code'; body: { playerId: string; year: number } }
  | { path: 'bulk'; body: { year: number; action: 'PAID' | 'WAIVED'; playerIds: string[]; note?: string } };

const SUCCESS_TEXT: Record<MembershipWrite['path'], string> = {
  paid: 'Đã ghi nhận đã đóng hội phí',
  waive: 'Đã miễn hội phí',
  undo: 'Đã hoàn tác',
  'cancel-code': 'Đã hủy mã chuyển khoản',
  bulk: 'Đã cập nhật các VĐV đã chọn',
};

/** One write path of the membership list. `onDone` refetches the table; a modal with its own error line passes `toastErrors: false`. */
export function useMembershipWrite(onDone: () => unknown, toastErrors = true) {
  return useApiMutation<MembershipWrite, unknown>({
    toastErrors,
    messages: MEMBERSHIP_ERROR_MESSAGES,
    call: ({ path, body }) => apiFetch(`/admin/memberships/${path}`, { method: 'POST', body }),
    successText: (data, { path }) => (path === 'bulk' ? bulkResultText((data as { data: { changed: number; unchanged: number; skipped: number } }).data) : SUCCESS_TEXT[path]),
    invalidate: [['data']],
    onSuccess: onDone,
  });
}
