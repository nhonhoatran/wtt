import { MEMBERSHIP_BULK_MAX, MEMBERSHIP_NOTE_MAX, MEMBERSHIP_NOTE_MIN, type MembershipDisplayStatus } from '@kamito/shared';

export const MEMBERSHIP_STATUS_LABELS: Record<MembershipDisplayStatus, string> = {
  PAID: 'Đã đóng',
  WAIVED: 'Được miễn',
  PENDING: 'Chờ chuyển khoản',
  NONE: 'Chưa đóng',
};

export const MEMBERSHIP_STATUS_COLORS: Record<MembershipDisplayStatus, string | undefined> = {
  PAID: 'green',
  WAIVED: 'blue',
  PENDING: 'gold',
  NONE: undefined,
};

export const MEMBERSHIP_STATUS_OPTIONS = (['PAID', 'WAIVED', 'PENDING', 'NONE'] as const).map((value) => ({ value, label: MEMBERSHIP_STATUS_LABELS[value] }));

export const MEMBERSHIP_ERROR_MESSAGES: Record<string, string> = {
  PLAYER_MERGED: 'Hồ sơ này đã được gộp vào hồ sơ khác; tải lại danh sách.',
  PLAYER_NOT_FOUND: 'Không tìm thấy VĐV; tải lại danh sách.',
  VALIDATION_FAILED: 'Thông tin chưa hợp lệ.',
  MEMBERSHIP_DECIDED: 'Hội viên này đã được ghi nhận khác; bấm "Hoàn tác" trước rồi làm lại.',
};

export const MEMBERSHIP_PAGE_HINT =
  '"Chưa đóng" là chưa có ghi nhận nào (người dùng cũng thấy "Chưa đóng" sau khi hoàn tác); "Chờ chuyển khoản" là người dùng đã lấy mã chuyển khoản nhưng BTC chưa xác nhận. Đã đóng hoặc được miễn muốn đổi phải "Hoàn tác" trước.';
export const WAIVE_NOTE_LABEL = 'Lý do miễn phí';
export const WAIVE_NOTE_HELP = `Bắt buộc, từ ${MEMBERSHIP_NOTE_MIN} đến ${MEMBERSHIP_NOTE_MAX} ký tự, ví dụ "Đội tuyển quốc gia".`;
export const BULK_LIMIT_TEXT = `Tối đa ${MEMBERSHIP_BULK_MAX} VĐV mỗi lần`;
export const CODE_SEARCH_PLACEHOLDER = 'Tìm theo mã chuyển khoản hội phí';

export const codeMissText = (code: string, year: number) => `Không có hội viên nào có mã ${code} trong năm ${year}.`;

/** Five years around the current one; the year of a row outside it is still shown by the table. */
export function membershipYearOptions(current: number): { value: string; label: string }[] {
  return [-2, -1, 0, 1, 2].map((offset) => ({ value: String(current + offset), label: `Năm ${current + offset}` }));
}

export const PAID_DATE_LABEL = 'Ngày nhận tiền';
export const PAID_DATE_HELP = 'Mặc định là hôm nay; chọn ngày sao kê nếu BTC đối chiếu muộn.';

/** "Đã đóng 3 · bỏ qua 2 (đã ghi nhận khác, cần Hoàn tác)" for a bulk answer. */
export function bulkResultText({ changed, unchanged, skipped }: { changed: number; unchanged: number; skipped: number }): string {
  const parts = [`Đã cập nhật ${changed} VĐV`];
  if (unchanged > 0) parts.push(`${unchanged} VĐV đã đúng trạng thái`);
  if (skipped > 0) parts.push(`bỏ qua ${skipped} VĐV đã ghi nhận khác (cần "Hoàn tác" trước)`);
  return parts.join(' · ');
}
