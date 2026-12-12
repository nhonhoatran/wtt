import { useLocale } from '../../i18n/locale';

const vi = {
  umpire: 'Trọng tài', staffOnly: 'Đăng nhập bằng tài khoản do ban tổ chức cấp. Bạn vẫn có thể xem giải mà không đăng nhập.',
  email: 'Email', password: 'Mật khẩu', signIn: 'Đăng nhập', signOut: 'Đăng xuất',
  rotate: 'Đổi mật khẩu', rotateHelp: 'Đổi mật khẩu tạm trước khi nhập điểm.',
  currentPassword: 'Mật khẩu hiện tại', newPassword: 'Mật khẩu mới', repeatPassword: 'Nhập lại mật khẩu mới',
  passwordMismatch: 'Hai mật khẩu mới chưa khớp.', checking: 'Đang kiểm tra phiên đăng nhập…',
  checkSession: 'Kiểm tra lại phiên', sessionOffline: 'Chưa xác minh được phiên đăng nhập. Kết nối mạng rồi thử lại; thao tác chờ gửi vẫn được giữ.',
  denied: 'Tài khoản hiện không có quyền truy cập màn trọng tài.', list: 'Trận được phân', allMatches: 'Danh sách trận',
  open: 'Chưa chốt', official: 'Đã chốt', noMatches: 'Chưa có trận phù hợp. Hãy kiểm tra phân công với ban tổ chức.',
  search: 'Tìm số trận hoặc tên VĐV', openMatch: 'Mở trận', notReady: 'Chưa đủ hai bên thi đấu.',
  tieUnsupported: 'Trận đồng đội cần nhập từng trận con trên màn điều hành. App hiện chỉ hiển thị thông tin trận này.',
  readOnly: 'Trận này hiện chỉ được xem. Kiểm tra trạng thái và phân công trước khi nhập điểm.',
  pointsMode: 'Bấm từng điểm', gamesMode: 'Nhập điểm từng ván', savedGames: 'Ván đã lưu',
  modeChanged: 'Chế độ nhập điểm đã đổi. Bản đang sửa được giữ; tải lại và bỏ bản sửa khi đã đối chiếu để chuyển chế độ.',
  addPoint: 'Thêm điểm cho', undo: 'Hoàn tác điểm', edit: 'Sửa điểm ván hiện tại', score1: 'Điểm bên 1', score2: 'Điểm bên 2',
  apply: 'Lưu điểm sửa', cancel: 'Hủy', invalidScore: 'Tỷ số chưa hợp lệ theo thể thức trận.',
  pending: 'Thao tác chờ gửi', sending: 'Đang gửi điểm…', synced: 'Điểm đã đồng bộ',
  offline: 'Chưa kết nối được. Điểm mới được giữ trên máy và sẽ gửi khi kết nối lại.',
  server: 'Máy chủ chưa nhận được điểm. Đang giữ các thao tác để thử lại.',
  storage: 'Chưa lưu được điểm trên thiết bị. Tạm dừng nhập để tránh mất thao tác.',
  conflict: 'Điểm trên máy chủ đã đổi. Thao tác đang giữ chưa được gửi; hãy đối chiếu trước khi bỏ thao tác.',
  held: 'Trận đã kết thúc. Thao tác đang giữ sẽ chỉ gửi tiếp sau khi hủy kết thúc và kiểm tra lại.',
  unassigned: 'Không còn quyền gửi điểm cho trận này. Thao tác đang giữ cần được đối chiếu với ban tổ chức.',
  invalid: 'Máy chủ từ chối thao tác. Thao tác vẫn được giữ; hãy kiểm tra tỷ số trước khi bỏ.',
  uncertain: 'Chưa xác định được điểm hiện tại. Tạm dừng nhập và kiểm tra lại với máy chủ.',
  queueFull: 'Đã đạt giới hạn thao tác chờ gửi. Kết nối mạng và đồng bộ trước khi nhập tiếp.',
  decided: 'Đã đủ ván thắng. Đồng bộ mọi điểm rồi kiểm tra và chốt kết quả.',
  closed: 'Trận hiện không nhận thêm điểm.', needsSet: 'Cần sửa lại điểm ván hiện tại trước khi bấm tiếp.',
  owner: 'Trận đang được mở ở một màn khác. Quay lại màn đó hoặc đóng rồi mở lại.',
  retry: 'Thử lại', discard: 'Bỏ thao tác đang giữ', discardTitle: 'Bỏ các thao tác chưa đối soát?',
  discardHelp: 'Điểm đã có trên máy chủ được giữ nguyên. Thao tác chỉ có trên máy này sẽ bị bỏ. Hãy ghi lại và đối chiếu với ban tổ chức trước.',
  signOutHelp: 'Thao tác chờ gửi vẫn ở trên máy, chỉ tài khoản này có thể mở lại và đối soát. Khi không có mạng, phiên trên máy chủ có thể chưa được thu hồi.',
  confirm: 'Đồng ý', error: 'Chưa thực hiện được. Kiểm tra kết nối và thử lại.',
  credentials: 'Email hoặc mật khẩu không đúng, hoặc tài khoản chưa được phép đăng nhập.',
  expired: 'Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.', rate: 'Thử quá nhiều lần. Vui lòng chờ rồi thử lại.',
  passwordInvalid: 'Chưa đổi được mật khẩu. Kiểm tra mật khẩu hiện tại và yêu cầu mật khẩu của ban tổ chức.',
  localSignOut: 'Đã đăng xuất trên máy. Chưa xác nhận được việc thu hồi phiên trên máy chủ.',
};
type Copy = { [K in keyof typeof vi]: string };
const en: Copy = {
  umpire: 'Umpire', staffOnly: 'Sign in with the account issued by the organiser. You can browse events without signing in.',
  email: 'Email', password: 'Password', signIn: 'Sign in', signOut: 'Sign out',
  rotate: 'Change password', rotateHelp: 'Replace your temporary password before entering scores.',
  currentPassword: 'Current password', newPassword: 'New password', repeatPassword: 'Repeat new password',
  passwordMismatch: 'The new passwords do not match.', checking: 'Checking your session…',
  checkSession: 'Check session again', sessionOffline: 'Your session could not be verified. Connect and try again; queued actions are kept.',
  denied: 'This account does not have access to umpire screens.', list: 'Assigned matches', allMatches: 'Match list',
  open: 'Not confirmed', official: 'Confirmed', noMatches: 'No matching matches. Check your assignment with the organiser.',
  search: 'Search match number or player', openMatch: 'Open match', notReady: 'Both competitors are not ready yet.',
  tieUnsupported: 'Team ties require individual rubber entry on the operations screen. This app displays the tie for reference.',
  readOnly: 'This match is currently read only. Check its status and assignment before entering points.',
  pointsMode: 'Point scoring', gamesMode: 'Game scores', savedGames: 'Saved games',
  modeChanged: 'The scoring mode changed. Your edits are kept; reload and discard them after comparing scores to switch modes.',
  addPoint: 'Add point for', undo: 'Undo point', edit: 'Edit current game', score1: 'Side 1 score', score2: 'Side 2 score',
  apply: 'Save score edit', cancel: 'Cancel', invalidScore: 'The score is invalid for this match format.',
  pending: 'Queued actions', sending: 'Sending points…', synced: 'Points are synced',
  offline: 'Connection unavailable. New points stay on this device and send when the connection returns.',
  server: 'The server has not accepted the points yet. Your actions are kept for retry.',
  storage: 'Points could not be saved on this device. Scoring is paused to protect your actions.',
  conflict: 'Server scores have changed. Queued actions are held; compare scores before discarding them.',
  held: 'The match has finished. Held actions only resume after reopening and checking the match.',
  unassigned: 'You can no longer send points for this match. Reconcile held actions with the organiser.',
  invalid: 'The server rejected an action. It is kept; check the score before discarding it.',
  uncertain: 'The current score is uncertain. Scoring is paused until the server state is checked.',
  queueFull: 'The queue is full. Connect and sync before entering more points.',
  decided: 'Enough games have been won. Sync every point, then review and confirm the result.',
  closed: 'This match is not accepting points.', needsSet: 'Correct the current game score before adding more points.',
  owner: 'This match is active in another screen. Return there or close it and reopen.',
  retry: 'Retry', discard: 'Discard held actions', discardTitle: 'Discard unreconciled actions?',
  discardHelp: 'Scores already on the server stay. Actions only on this device are removed. Record and reconcile them with the organiser first.',
  signOutHelp: 'Queued actions stay on this device for this account to review. Without a connection, the server session may remain active.',
  confirm: 'Continue', error: 'The action could not be completed. Check your connection and try again.',
  credentials: 'Incorrect email or password, or the account cannot sign in.',
  expired: 'Your session expired. Sign in again to continue.', rate: 'Too many attempts. Please wait before trying again.',
  passwordInvalid: 'Password change failed. Check your current password and the organiser’s password requirements.',
  localSignOut: 'Signed out on this device. Server session revocation could not be confirmed.',
};
export function useUmpireCopy() { return useLocale().locale === 'vi' ? vi : en; }
export function errorText(code: string | null, copy: Copy) {
  if (!code) return null;
  if (['UNAUTHORIZED', 'INVALID_CREDENTIALS', 'INVALID_EMAIL_OR_PASSWORD'].includes(code)) return copy.credentials;
  if (['SESSION_EXPIRED', 'SESSION_CHECK_REQUIRED'].includes(code)) return copy.expired;
  if (code === 'SIGN_OUT_LOCAL_ONLY') return copy.localSignOut;
  if (code === 'TOO_MANY_REQUESTS') return copy.rate;
  if (code === 'FORBIDDEN') return copy.denied;
  if (code === 'TOKEN_STORAGE_ERROR') return copy.storage;
  if (['MATCH_VERSION_CONFLICT', 'POINT_SEQ_CONFLICT'].includes(code)) return copy.conflict;
  if (code === 'MATCH_NOT_ASSIGNED') return copy.unassigned;
  if (code === 'SCORE_INVALID') return copy.invalidScore;
  return copy.error;
}
