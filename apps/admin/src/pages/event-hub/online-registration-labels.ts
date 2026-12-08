import { PAYMENT_CODE_PREFIX, paymentCodeInText, PAYMENT_FILTER_VALUES, type AdminRegistrationPayment, type AdminRegistrationRow, type RegistrationCancelReasonName, type RegistrationPaymentState } from '@kamito/shared';

export type OnlineRegistrationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type RegistrationFlag = 'GENDER' | 'MIXED_PAIR' | 'AGE_UNKNOWN' | 'AGE_ABOVE' | 'AGE_BELOW' | 'CAPACITY' | 'DUPLICATE_PENDING' | 'PROPOSED_PARTNER';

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
  PROPOSED_PARTNER: 'Đồng đội chưa có hồ sơ',
};

export const REGISTRATION_FLAG_COLORS: Record<RegistrationFlag, string> = {
  GENDER: 'orange',
  MIXED_PAIR: 'orange',
  AGE_UNKNOWN: 'orange',
  AGE_ABOVE: 'orange',
  AGE_BELOW: 'orange',
  CAPACITY: 'gold',
  DUPLICATE_PENDING: 'orange',
  PROPOSED_PARTNER: 'orange',
};

/** A flag code this build does not know is still shown, as the raw code. */
export const registrationFlagLabel = (code: string): string => REGISTRATION_FLAG_LABELS[code as RegistrationFlag] ?? code;
export const registrationFlagColor = (code: string): string => REGISTRATION_FLAG_COLORS[code as RegistrationFlag] ?? 'orange';

/** The typed-partner flag is true only while the partner has no profile; once decided the row lists both players. */
export const visibleFlags = (row: Pick<AdminRegistrationRow, 'flags' | 'proposedPartner'>) =>
  row.flags.filter((flag) => flag.code !== 'PROPOSED_PARTNER' || row.proposedPartner !== null);

/** The typed partner as the inbox writes people without a profile: "Name (chưa có hồ sơ)". */
export const proposedPartnerName = (partner: NonNullable<AdminRegistrationRow['proposedPartner']>): string => `${partner.fullName} (chưa có hồ sơ)`;

export const REGISTRATION_FIELD_LABELS = {
  btcNote: 'Ghi chú gửi người đăng ký (hiển thị trong email và trang tài khoản)',
  overrideReason: 'Lý do ghi đè (nội bộ)',
  partnerBlock: 'Đồng đội đề xuất',
  partnerNeedsProfile: 'Đang bắt buộc hội viên: không tạo hồ sơ mới khi duyệt được. Hãy tạo hồ sơ ở mục Người chơi, ghi nhận hội viên, rồi chọn hồ sơ đó trong danh sách bên phải.',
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

export const PAYMENT_STATE_LABELS: Record<RegistrationPaymentState, string> = {
  AWAITING: 'Chờ chuyển khoản',
  PAID: 'Đã thanh toán',
  REFUND_NEEDED: 'Cần hoàn tiền',
  REFUNDED: 'Đã hoàn tiền',
  UNPAID: 'Hết hạn',
};

export const PAYMENT_STATE_COLORS: Record<RegistrationPaymentState, string | undefined> = {
  AWAITING: 'gold',
  PAID: 'green',
  REFUND_NEEDED: 'orange',
  REFUNDED: undefined,
  UNPAID: undefined,
};

/** The three values the API accepts as filter[payment]. */
export const PAYMENT_STATE_OPTIONS = PAYMENT_FILTER_VALUES.map((value) => ({ value, label: PAYMENT_STATE_LABELS[value] }));

/** Same words as the API's PAYMENT_NOT_CONFIRMED message (registration-approval.service.ts): "tiền", like the "Đã nhận tiền" button. */
export const PAYMENT_NOT_CONFIRMED_TOOLTIP = 'Chưa xác nhận đã nhận tiền';

/** UNPAID is only worth a tag when the sweep cancelled the row; a visitor-cancelled unpaid row has nothing to say. */
export function paymentTagOf(payment: AdminRegistrationPayment, cancelReason: RegistrationCancelReasonName | null): { label: string; color: string | undefined } | null {
  if (payment.state === 'UNPAID' && cancelReason !== 'PAYMENT_EXPIRED') return null;
  return { label: PAYMENT_STATE_LABELS[payment.state], color: PAYMENT_STATE_COLORS[payment.state] };
}

/** formatTime is the page's date formatter; an awaiting row past its deadline reads as a warning. */
export function paymentDueText(payment: Pick<AdminRegistrationPayment, 'dueAt' | 'state'>, now: Date, formatTime: (iso: string) => string): { text: string; overdue: boolean } {
  const overdue = payment.state === 'AWAITING' && new Date(payment.dueAt).getTime() < now.getTime();
  return { text: `${overdue ? 'Hết hạn' : 'Hạn'} ${formatTime(payment.dueAt)}`, overdue };
}

export type RegistrationPaymentAction = 'confirm' | 'unconfirm' | 'refunded';

/** Payment buttons a row offers: confirm while awaiting, undo while paid and undecided (or a mistaken confirm on a refund row), refund once refund is due. */
export function paymentActionsOf(row: Pick<AdminRegistrationRow, 'status' | 'payment'>): RegistrationPaymentAction[] {
  const state = row.payment?.state;
  const actions: RegistrationPaymentAction[] = [];
  if (state === 'AWAITING') actions.push('confirm');
  if ((state === 'PAID' && row.status === 'PENDING') || state === 'REFUND_NEEDED') actions.push('unconfirm');
  if (state === 'REFUND_NEEDED') actions.push('refunded');
  return actions;
}

export const PAYMENT_UNDO_OVERDUE_WARNING = 'Đã hết hạn chuyển khoản: đăng ký sẽ tự hủy trong vài phút sau khi hủy xác nhận.';

/** The sweep cancels a PENDING row past its deadline with no receipt, so undoing its confirm leads to an automatic cancel. */
export const undoOverdueWarning = (row: Pick<AdminRegistrationRow, 'status' | 'payment'>, now: Date): string | undefined =>
  row.status === 'PENDING' && row.payment && !row.payment.receipt && new Date(row.payment.dueAt).getTime() < now.getTime() ? PAYMENT_UNDO_OVERDUE_WARNING : undefined;

/** A pasted bank-statement line gives the first transfer code in it (current prefix from the list response, then the default one); text without one is sent as typed. */
export const paymentCodeFromText = (text: string, prefix: string = PAYMENT_CODE_PREFIX): string =>
  paymentCodeInText(text, prefix) ?? paymentCodeInText(text) ?? text.trim();

/** Why "Duyệt" is disabled; one reason at a time, the draw lock first. */
export function approveBlockedReason(row: Pick<AdminRegistrationRow, 'drawLocked' | 'payment'>): string | undefined {
  if (row.drawLocked) return DRAW_LOCKED_TOOLTIP;
  return row.payment && row.payment.state !== 'PAID' ? PAYMENT_NOT_CONFIRMED_TOOLTIP : undefined;
}
