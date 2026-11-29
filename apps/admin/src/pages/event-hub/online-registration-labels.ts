export type OnlineRegistrationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type RegistrationFlag = 'GENDER' | 'MIXED_PAIR' | 'AGE_UNKNOWN' | 'AGE_ABOVE' | 'AGE_BELOW' | 'CAPACITY' | 'DUPLICATE_PENDING';

export const REGISTRATION_STATUS_LABELS: Record<OnlineRegistrationStatus, string> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
  CANCELLED: 'Đã hủy',
};

export const REGISTRATION_STATUS_COLORS: Record<OnlineRegistrationStatus, string | undefined> = {
  PENDING: 'gold',
  APPROVED: 'green',
  REJECTED: 'red',
  CANCELLED: undefined,
};

export const REGISTRATION_STATUS_OPTIONS = Object.entries(REGISTRATION_STATUS_LABELS).map(([value, label]) => ({ value, label }));

/** The queue opens on what needs a decision. */
export const DEFAULT_REGISTRATION_STATUS: OnlineRegistrationStatus = 'PENDING';

export const REGISTRATION_FLAG_LABELS: Record<RegistrationFlag, string> = {
  GENDER: 'Giới tính không khớp',
  MIXED_PAIR: 'Đôi nam nữ chưa đúng',
  AGE_UNKNOWN: 'Thiếu năm sinh',
  AGE_ABOVE: 'Quá tuổi',
  AGE_BELOW: 'Chưa đủ tuổi',
  CAPACITY: 'Đã đủ suất',
  DUPLICATE_PENDING: 'Trùng yêu cầu chờ duyệt',
};

export const REGISTRATION_FLAG_COLORS: Record<RegistrationFlag, string> = {
  GENDER: 'orange',
  MIXED_PAIR: 'orange',
  AGE_UNKNOWN: 'orange',
  AGE_ABOVE: 'orange',
  AGE_BELOW: 'orange',
  CAPACITY: 'gold',
  DUPLICATE_PENDING: 'orange',
};

/** A flag code this build does not know is still shown, as the raw code. */
export const registrationFlagLabel = (code: string): string => REGISTRATION_FLAG_LABELS[code as RegistrationFlag] ?? code;
export const registrationFlagColor = (code: string): string => REGISTRATION_FLAG_COLORS[code as RegistrationFlag] ?? 'orange';

export const REGISTRATION_FIELD_LABELS = {
  btcNote: 'Ghi chú gửi người đăng ký (hiển thị trong email và trang tài khoản)',
  overrideReason: 'Lý do ghi đè (nội bộ)',
} as const;

/** Same minimum as the API's `overrideReason`. */
export const OVERRIDE_REASON_MIN = 5;
export const OVERRIDE_REASON_HELP = `Lý do tối thiểu ${OVERRIDE_REASON_MIN} ký tự`;
export const DRAW_LOCKED_TOOLTIP = 'Nội dung đã công bố nhánh đấu';

export const registrationCountsKey = (eventId: string) => ['admin-registration-counts', eventId];

export interface RegistrationCount {
  subEventId: string;
  pending: number;
}

export const pendingOf = (counts: readonly RegistrationCount[] | undefined, subEventId: string): number =>
  counts?.find((row) => row.subEventId === subEventId)?.pending ?? 0;

export const totalPending = (counts: readonly RegistrationCount[] | undefined): number => (counts ?? []).reduce((sum, row) => sum + row.pending, 0);

/** "5/16" when the content has a limit, otherwise just the count. */
export const capacityText = (confirmed: number, maxEntries: number | null | undefined): string =>
  maxEntries == null ? String(confirmed) : `${confirmed}/${maxEntries}`;

/** The reason may be sent once it has the minimum length after trimming. */
export const overrideReasonReady = (reason: string): boolean => reason.trim().length >= OVERRIDE_REASON_MIN;
