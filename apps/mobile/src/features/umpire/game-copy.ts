import { useLocale } from '../../i18n/locale';
import { StaffError } from './staff-api';

const vi = {
  title: 'Nhập điểm từng ván', game: 'Ván', score: 'Điểm', add: 'Thêm ván', remove: 'Bỏ ván cuối',
  save: 'Lưu điểm các ván', saved: 'Điểm các ván đã được lưu.', saving: 'Đang xử lý…',
  empty: 'Chưa có điểm ván. Thêm ván để nhập tỷ số.', draft: 'Tỷ số đang sửa chưa được lưu trên máy chủ.',
  invalid: 'Kiểm tra điểm từng ván theo thể thức trận. Chỉ ván cuối có thể đang đấu dở.',
  changed: 'Trận trên máy chủ đã thay đổi. Bản đang sửa được giữ; tải lại để đối chiếu trước khi lưu tiếp.',
  reload: 'Tải lại điểm máy chủ', reloadTitle: 'Tải lại và bỏ bản đang sửa?',
  reloadHelp: 'Chỉ điểm chưa lưu trong biểu mẫu này bị bỏ. Điểm đã lưu trên máy chủ được giữ nguyên.',
  leaveTitle: 'Rời màn khi chưa lưu?', leaveHelp: 'Tỷ số đang nhập chưa được lưu. Ở lại để lưu hoặc bỏ bản đang sửa trước khi rời màn.',
  leave: 'Bỏ bản sửa và rời màn', cancel: 'Ở lại', dismiss: 'Hủy', wait: 'Chờ kiểm tra thao tác hiện tại trước khi rời màn.',
  unknown: 'Chưa xác nhận được thao tác đã lưu hay chưa. Bản đang sửa được giữ; tải lại điểm máy chủ để đối chiếu.',
  denied: 'Bạn không còn quyền cập nhật trận này. Điểm đang sửa được giữ để đối chiếu.',
  unavailable: 'Chưa thực hiện được. Kiểm tra kết nối và thử lại.',
  finished: 'Trận đã được đánh dấu kết thúc; kết quả chưa được chốt.',
  start: 'Bắt đầu trận', finish: 'Kết thúc trận', unfinish: 'Hủy kết thúc trận', finishHelp: 'Ghi nhận thời điểm ngừng thi đấu. Bạn sẽ kiểm tra và chốt kết quả ở bước riêng.',
  unfinishHelp: 'Trận sẽ được mở để tiếp tục nhập điểm. Các thao tác điểm đang giữ có thể được gửi lại sau khi đối soát.',
  finishFirst: 'Lưu mọi điểm và kết thúc trận trước khi kiểm tra, chốt kết quả.',
  review: 'Kiểm tra kết quả', reviewTitle: 'Kiểm tra trước khi chốt', confirm: 'Xác nhận kết quả',
  result: 'Loại kết quả', normal: 'Kết quả thường', retired: 'Bỏ cuộc sau khi đã đấu', winner: 'Bên thắng',
  confirmHelp: 'Chốt sẽ công bố kết quả và cập nhật các vòng tiếp theo. Kiểm tra đúng hai bên và tỷ số trước khi xác nhận.',
  invalidResult: 'Kết quả chưa hợp lệ. Kết quả thường cần đủ ván thắng; bỏ cuộc cần có điểm đã đấu và chọn bên thắng.',
  reviewChanged: 'Điểm hoặc trạng thái trận đã thay đổi. Đóng phần kiểm tra, tải lại và kiểm tra kết quả mới.',
};
export type GameCopy = { [K in keyof typeof vi]: string };
const en: GameCopy = {
  title: 'Game scores', game: 'Game', score: 'Score', add: 'Add game', remove: 'Remove last game',
  save: 'Save game scores', saved: 'Game scores have been saved.', saving: 'Working…',
  empty: 'No game scores yet. Add a game to enter scores.', draft: 'These edits have not been saved to the server.',
  invalid: 'Check every game against the match format. Only the last game may be unfinished.',
  changed: 'The server match has changed. Your edits are kept; reload and compare before saving again.',
  reload: 'Reload server scores', reloadTitle: 'Reload and discard these edits?',
  reloadHelp: 'Only unsaved edits in this form are discarded. Server scores stay unchanged.',
  leaveTitle: 'Leave with unsaved scores?', leaveHelp: 'These scores are not saved. Stay to save them, or discard your edits before leaving.',
  leave: 'Discard edits and leave', cancel: 'Stay', dismiss: 'Cancel', wait: 'Wait for the current action to be checked before leaving.',
  unknown: 'The action could not be confirmed. Your edits are kept; reload server scores to compare before continuing.',
  denied: 'You can no longer update this match. Your edits are kept for review.',
  unavailable: 'The action could not be completed. Check your connection and try again.',
  finished: 'Play has been marked finished; the result is not confirmed yet.',
  start: 'Start match', finish: 'Finish match', unfinish: 'Cancel finish', finishHelp: 'Record the end of play. Review and confirm the result in a separate step.',
  unfinishHelp: 'Scoring will reopen. Held point actions may resume after reconciliation.',
  finishFirst: 'Save all scores and finish play before reviewing and confirming the result.',
  review: 'Review result', reviewTitle: 'Review before confirmation', confirm: 'Confirm result',
  result: 'Result type', normal: 'Normal result', retired: 'Retirement after play', winner: 'Winner',
  confirmHelp: 'Confirmation publishes the result and advances later rounds. Check both sides and every score before confirming.',
  invalidResult: 'The result is incomplete. A normal result needs enough games won; retirement needs points played and an explicit winner.',
  reviewChanged: 'Scores or match status changed. Close this review, reload and check the new result.',
};
export function useGameCopy(): GameCopy { return useLocale().locale === 'vi' ? vi : en; }
export function gameError(error: unknown, copy: GameCopy): string {
  if (error instanceof StaffError) {
    if (['MATCH_VERSION_CONFLICT', 'STALE_DRAFT'].includes(error.code)) return copy.changed;
    if (error.code === 'MATCH_NOT_ASSIGNED' || error.statusCode === 403) return copy.denied;
    if (error.code === 'SCORE_INVALID') return copy.invalid;
    if (error.statusCode > 0) return copy.unavailable;
  }
  return copy.unknown;
}
