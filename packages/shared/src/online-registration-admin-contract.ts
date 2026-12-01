import { z } from 'zod';
import { isRealCalendarDate, personBirthDateSchema, PUBLIC_NEW_PROFILE_NAME_MAX, PUBLIC_NEW_PROFILE_NAME_MIN } from './public-account-contract.js';
import type { RegistrationAnswer } from './registration-questions.js';
import type { PlayerClaimKindName, PlayerClaimStatusName, RegistrationStatusName } from './public-account-views.js';
import type { RegistrationCancelReasonName, RegistrationPaymentState } from './registration-payment.js';
import { PLAYER_CLUB_MAX_LENGTH } from './public-player-slug.js';

/** Admin API of player claims and online registrations; base `/api/v1/admin`. */

export const DECISION_NOTE_MAX = 500;

export type OnlineRegistrationAdminErrorCode =
  | 'CLAIM_NOT_FOUND'
  | 'CLAIM_NOT_PENDING'
  | 'CLAIM_NOT_APPROVED'
  | 'CLAIM_KIND_MISMATCH'
  | 'ALREADY_LINKED'
  | 'PLAYER_ALREADY_CLAIMED'
  | 'PLAYER_UNAVAILABLE'
  | 'REGISTRATION_NOT_FOUND'
  | 'REGISTRATION_NOT_PENDING'
  | 'SUB_EVENT_DRAW_LOCKED'
  | 'REGISTRANT_NOT_OWNER'
  | 'CLAIMED_BY_DIFFERENT_USERS'
  | 'PENDING_REGISTRATION_CONFLICT'
  | 'PAYMENT_NOT_CONFIRMED'
  | 'PAYMENT_NOT_REQUIRED'
  | 'REFUND_NOT_NEEDED'
  | 'RECEIPT_NOT_FOUND'
  | 'PARTNER_DECISION_REQUIRED'
  | 'PARTNER_NOT_PROPOSED';

export type OnlineRegistrationWarningCode = 'ACCOUNT_NOTICE_DELAYED';

// Any control character except "\n" (U+000A).
// eslint-disable-next-line no-control-regex -- the point is to detect control characters
const CONTROL_EXCEPT_NEWLINE = /[\u0000-\u0009\u000b-\u001f\u007f]/;

/** Free-text decision note: CRLF becomes LF, trimmed, at most 500 chars, no control characters but `\n`; empty means no note. */
export const decisionNoteSchema = z
  .string()
  .transform((value) => value.replace(/\r\n/g, '\n').trim())
  .pipe(
    z
      .string()
      .max(DECISION_NOTE_MAX)
      .refine((value) => !CONTROL_EXCEPT_NEWLINE.test(value), 'Ghi chú chứa ký tự không hợp lệ'),
  )
  .transform((value) => value || undefined);

const note = decisionNoteSchema.optional();
const reason = (min: number) => z.string().trim().min(min).max(DECISION_NOTE_MAX);

export const claimDecisionBody = z.object({ note });
export const claimRevokeBody = z.object({ reason: reason(3) });
export const newProfileCreatePlayerBody = z.object({
  fullName: z.string().trim().min(PUBLIC_NEW_PROFILE_NAME_MIN).max(PUBLIC_NEW_PROFILE_NAME_MAX),
  gender: z.enum(['MALE', 'FEMALE']),
  birthDate: personBirthDateSchema,
  club: z
    .string()
    .trim()
    .max(PLAYER_CLUB_MAX_LENGTH)
    .nullable()
    .optional()
    .transform((value) => value || null),
  note,
});
export const claimLinkBody = z.object({ playerId: z.uuid(), note });
/** Approving a registration with a typed partner: link an existing profile or create a private one. */
export const partnerDecisionBody = z.union([z.strictObject({ playerId: z.uuid() }), z.strictObject({ create: newProfileCreatePlayerBody.omit({ note: true }) })]);
export const registrationApproveBody = z.object({ note, overrideReason: reason(5).optional(), partner: partnerDecisionBody.optional() });
export const registrationRejectBody = z.object({ note });
/** Body of "Đã nhận tiền", "hủy xác nhận" and "đã hoàn tiền": an optional audit note only. */
export const registrationPaymentActionBody = z.object({ note: decisionNoteSchema.optional() });

const dateText = z.string().refine(isRealCalendarDate, 'Ngày không hợp lệ (định dạng YYYY-MM-DD)');
const timeText = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ không hợp lệ (định dạng HH:mm)');

/** Wall clock in the event timezone, same strings the session form sends; the API converts to UTC and re-checks the order. `null` clears the window. */
export const registrationWindowInput = z
  .object({ opensDate: dateText, opensTime: timeText, closesDate: dateText, closesTime: timeText })
  .refine((window) => `${window.opensDate}T${window.opensTime}` < `${window.closesDate}T${window.closesTime}`, {
    path: ['closesTime'],
    message: 'Giờ đóng phải sau giờ mở',
  })
  .nullable();

export type ClaimDecisionBody = z.infer<typeof claimDecisionBody>;
export type ClaimRevokeBody = z.infer<typeof claimRevokeBody>;
export type NewProfileCreatePlayerBody = z.infer<typeof newProfileCreatePlayerBody>;
export type ClaimLinkBody = z.infer<typeof claimLinkBody>;
export type PartnerDecisionBody = z.infer<typeof partnerDecisionBody>;
export type RegistrationApproveBody = z.infer<typeof registrationApproveBody>;
export type RegistrationRejectBody = z.infer<typeof registrationRejectBody>;
export type RegistrationWindowInput = z.infer<typeof registrationWindowInput>;

export interface AdminRegistrationWindowView {
  opensDate: string;
  opensTime: string;
  closesDate: string;
  closesTime: string;
  /** ISO UTC instants. */
  opensAt: string;
  closesAt: string;
}

export interface AdminPlayerClaimRow {
  id: string;
  kind: PlayerClaimKindName;
  status: PlayerClaimStatusName;
  createdAt: string;
  reviewedAt: string | null;
  note: string | null;
  publicUser: { id: string; email: string; name: string };
  player: { id: string; code: string; fullName: string; publicDisplayName: string | null; club: string | null; birthYear: number | null; isActive: boolean; merged: boolean } | null;
  /** NEW_PROFILE only; the list carries the birth year, the full date of birth only the review. */
  proposed: { fullName: string; gender: 'MALE' | 'FEMALE' | null; birthYear: number | null; club: string | null } | null;
  otherActiveClaims: number;
}

export interface AdminPlayerCandidate {
  id: string;
  code: string;
  fullName: string;
  publicDisplayName: string | null;
  club: string | null;
  gender: 'MALE' | 'FEMALE';
  birthYear: number | null;
  isPublicProfile: boolean;
  linkedToAccount: boolean;
  match: 'NAME' | 'NAME_YEAR';
}

export interface AdminClaimReview {
  claimId: string;
  proposed: { fullName: string; gender: 'MALE' | 'FEMALE' | null; birthDate: string | null; club: string | null };
  /** At most 10. */
  candidates: AdminPlayerCandidate[];
}

/** Null on a free registration. The receipt image itself is fetched through a separate admin endpoint. */
export interface AdminRegistrationPayment {
  feeVnd: number;
  code: string;
  dueAt: string;
  state: RegistrationPaymentState;
  paidAt: string | null;
  paidBy: string | null;
  receipt: { uploadedAt: string } | null;
  refundedAt: string | null;
  refundedBy: string | null;
}

export interface AdminRegistrationRow {
  id: string;
  status: RegistrationStatusName;
  createdAt: string;
  reviewedAt: string | null;
  note: string | null;
  flags: { code: string; playerId?: string }[];
  drawLocked: boolean;
  registrant: { id: string; email: string; name: string };
  registrantOwns: string[];
  subEvent: { id: string; code: string; name: string };
  players: { id: string; code: string; fullName: string; club: string | null; gender: 'MALE' | 'FEMALE'; birthYear: number | null }[];
  entryId: string | null;
  payment: AdminRegistrationPayment | null;
  cancelReason: RegistrationCancelReasonName | null;
  /** Typed doubles partner awaiting a profile; birth year only (the full date lives in the partner review). Null otherwise. */
  proposedPartner: { fullName: string; club: string | null; birthYear: number | null } | null;
  /** Answers to the event questions with the label at answer time (may hold phone numbers). */
  answers: RegistrationAnswer[];
}

export interface AdminRegistrationCount {
  subEventId: string;
  pending: number;
}

/** Admin-only registration flag: another registrant already has a PENDING request naming one of the players. Never shown to visitors. */
export const REGISTRATION_FLAG_DUPLICATE_PENDING = 'DUPLICATE_PENDING';
