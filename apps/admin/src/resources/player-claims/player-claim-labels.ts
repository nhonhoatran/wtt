export type PlayerClaimStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED' | 'CANCELLED';
export type PlayerClaimKind = 'CLAIM_EXISTING' | 'NEW_PROFILE';

/** Ant Design Tag colour; kept exported because the event-hub labels file types its tones with it. */
export type LabelTone = 'gold' | 'green' | 'red' | 'default';

export const CLAIM_STATUS_LABELS: Record<PlayerClaimStatus, string> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã liên kết',
  REJECTED: 'Từ chối',
  REVOKED: 'Đã gỡ',
  CANCELLED: 'Đã hủy',
};

/** Neutral statuses have no colour (`undefined`), as the other status maps do. */
export const CLAIM_STATUS_COLORS: Record<PlayerClaimStatus, string | undefined> = {
  PENDING: 'gold',
  APPROVED: 'green',
  REJECTED: 'red',
  REVOKED: undefined,
  CANCELLED: undefined,
};

export const CLAIM_STATUS_OPTIONS = (Object.keys(CLAIM_STATUS_LABELS) as PlayerClaimStatus[]).map((value) => ({ value, label: CLAIM_STATUS_LABELS[value] }));

export const CLAIM_KIND_LABELS: Record<PlayerClaimKind, string> = {
  CLAIM_EXISTING: 'Nhận hồ sơ có sẵn',
  NEW_PROFILE: 'Hồ sơ mới',
};

export const CLAIM_KIND_COLORS: Record<PlayerClaimKind, string | undefined> = {
  CLAIM_EXISTING: 'blue',
  NEW_PROFILE: 'purple',
};

export const CLAIM_KIND_OPTIONS = (Object.keys(CLAIM_KIND_LABELS) as PlayerClaimKind[]).map((value) => ({ value, label: CLAIM_KIND_LABELS[value] }));

export const CLAIM_VERIFY_BANNER = 'Xác minh danh tính ngoài ứng dụng trước khi duyệt. Duyệt chỉ tạo liên kết, không bật hồ sơ công khai.';
export const NEW_PROFILE_BANNER =
  'Kiểm tra danh sách hồ sơ có thể trùng trước khi tạo. Hồ sơ mới tạo ở chế độ riêng tư (không công khai, noindex).';

export const OTHER_CLAIMS_LABEL = 'Có yêu cầu khác cho VĐV này';
export const NOTE_FIELD_LABEL = 'Ghi chú gửi người xem (hiển thị trong email và trang tài khoản)';
export const REVOKE_REASON_LABEL = 'Lý do gỡ (nội bộ, ghi vào nhật ký)';
export const REVOKE_REASON_HELP = 'Lý do tối thiểu 3 ký tự';
export const REVOKE_REASON_MIN = 3;

export const CLAIM_ACTION_LABELS = {
  createAndApprove: 'Tạo hồ sơ & duyệt',
  linkExisting: 'Liên kết hồ sơ này',
} as const;

/** Asked before a profile is created while profiles that may be the same person exist. */
export const DUPLICATE_CHECK_PROMPT = {
  title: 'Đã kiểm tra trùng?',
  content: 'Có hồ sơ có thể trùng. Chỉ tạo hồ sơ mới khi chắc chắn không phải cùng một người.',
  okText: 'Đã kiểm tra trùng',
} as const;

/** API error codes of the claim review endpoints. */
export const CLAIM_ERROR_MESSAGES: Record<string, string> = {
  CLAIM_KIND_MISMATCH: 'Thao tác này không dùng được cho loại yêu cầu này.',
  ALREADY_LINKED: 'Tài khoản này đã liên kết hồ sơ đó; hãy từ chối yêu cầu.',
  PLAYER_ALREADY_CLAIMED: 'Hồ sơ này đã được tài khoản khác liên kết. Hãy gỡ liên kết kia trước.',
  PLAYER_UNAVAILABLE: 'Hồ sơ VĐV này hiện không thể liên kết.',
  PLAYER_CONFLICT: 'Hồ sơ VĐV vừa thay đổi; tải lại rồi thử lại.',
  CLAIM_NOT_PENDING: 'Yêu cầu này đã được xử lý.',
  CLAIM_NOT_APPROVED: 'Chỉ gỡ được liên kết đã duyệt.',
};

export type DecisionKind = 'approve' | 'reject' | 'revoke';

export const DECISION_TEXT: Record<DecisionKind, { title: string; okText: string; success: string; danger: boolean }> = {
  approve: { title: 'Duyệt yêu cầu liên kết', okText: 'Duyệt', success: 'Đã duyệt yêu cầu liên kết', danger: false },
  reject: { title: 'Từ chối yêu cầu', okText: 'Từ chối', success: 'Đã từ chối yêu cầu', danger: true },
  revoke: { title: 'Gỡ liên kết VĐV', okText: 'Gỡ liên kết', success: 'Đã gỡ liên kết', danger: true },
};
