import type { App } from 'antd';

type MessageApi = ReturnType<typeof App.useApp>['message'];

/** Codes the API attaches to an already committed write; anything else is already a readable sentence. */
export const WARNING_LABELS: Record<string, string> = {
  PUBLIC_REFRESH_DELAYED: 'Đã lưu. Trang công khai sẽ cập nhật chậm hơn',
  ARTICLE_PUBLISHING_DELAYED: 'Đã lưu lịch đăng. Tác vụ đăng đang chậm; hệ thống sẽ kiểm tra lại tự động',
  ACCOUNT_NOTICE_DELAYED: 'Đã lưu. Email thông báo cho người xem sẽ gửi chậm',
  RANKING_RECOMPUTE_DELAYED: 'Đã lưu. Bảng xếp hạng sẽ cập nhật chậm hơn',
  RANKING_SNAPSHOT_REBUILD_SUGGESTED: 'Nên tạo lại bản chụp xếp hạng mới vì VĐV đã được gộp',
  PLAYER_BUSY: 'Có VĐV đang đấu ở bàn khác',
  TABLE_BUSY: 'Bàn này đang có trận đang đấu',
  ENTRY_UNIT_AMBIGUOUS: 'Cặp VĐV thuộc hai đơn vị khác nhau: hãy chọn đơn vị đăng ký cho cặp này',
  // Group draw with unit separation (phase 02b): the text depends on whether the collisions were unavoidable.
  UNIT_SEPARATION_RELAXED: 'Có bảng còn VĐV cùng đơn vị vì đơn vị có nhiều VĐV hơn số bảng',
  UNIT_SEPARATION_INCOMPLETE: 'Có bảng còn VĐV cùng đơn vị do vị trí hạt giống cố định',
  // Main draw with unit separation (phase 02c): a same-unit pair is left in the first round.
  UNIT_SEPARATION_FIRST_ROUND: 'Có VĐV cùng đơn vị gặp nhau ngay ở vòng đầu nhánh chính',
  // Seeds pinned before the draw (phase 02c): the draw is made, the pin is only off the usual rule.
  PIN_OFF_PATTERN: 'Có hạt giống được ghim ngoài vị trí theo luật',
  PIN_OUTSIDE_TIER: 'Có hạt giống được ghim vào bảng ngoài nhóm hạt giống của mình',
  FIRST_ROUND_REMATCH: 'Có VĐV cùng bảng gặp lại nhau ngay ở vòng đầu nhánh chính, thể thức này không tránh được',
};

export const warningLabel = (code: string) => WARNING_LABELS[code] ?? code;

export function showWarnings(message: MessageApi, warnings?: string[]) {
  warnings?.forEach((code) => void message.warning(warningLabel(code)));
}

/** Warnings carried next to `data` on a write response; Refine passes the raw body through. */
export const warningsOf = (response: unknown): string[] | undefined => (response as { warnings?: string[] } | null)?.warnings;
