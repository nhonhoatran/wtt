import type { RegistrationAnswer, RegistrationQuestion } from './registration-questions.js';
import type { RegistrationWindowState } from './registration-window.js';
import type { PublicRegistrationWindow } from './public-event-contract.js';
import type { PublicPlayerResult } from './public-ranking-contract.js';
import type { RegistrationCancelReasonName, RegistrationPaymentState } from './registration-payment.js';

/** Response shapes of the signed-in visitor endpoints. Dates are ISO strings; no contact, birth or eligibility text of other people. */

export type PlayerClaimStatusName = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED' | 'CANCELLED';
export type PlayerClaimKindName = 'CLAIM_EXISTING' | 'NEW_PROFILE';
export type RegistrationStatusName = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface PublicPlayerLookupItem {
  id: string;
  /** `publicDisplayName ?? fullName`: an alias suppresses the legal name. */
  name: string;
  club: string | null;
}

export interface PublicClaimProposed {
  fullName: string;
  gender: 'MALE' | 'FEMALE' | null;
  birthDate: string | null;
  club: string | null;
}

export interface PublicClaimView {
  id: string;
  kind: PlayerClaimKindName;
  status: PlayerClaimStatusName;
  /** Null for a NEW_PROFILE that is not approved yet. */
  player: PublicPlayerLookupItem | null;
  /** Public profile slug: only when APPROVED and the profile is public; otherwise null. */
  profileSlug: string | null;
  /** NEW_PROFILE only: the caller's own submitted values; gender and birthDate are null once decided. */
  proposed: PublicClaimProposed | null;
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
}

/** Bank details of the receiving account, shown to the signed-in registrant only; `qrPayload` is the VietQR string to render. */
export interface PublicRegistrationTransfer {
  bankName: string;
  bin: string;
  accountNumber: string;
  accountName: string;
  qrPayload: string;
}

/** Null on a free registration. `transfer` is null while the BTC bank account is not configured. */
export interface PublicRegistrationPayment {
  feeVnd: number;
  code: string;
  dueAt: string;
  state: RegistrationPaymentState;
  paidAt: string | null;
  receiptUploadedAt: string | null;
  canUploadReceipt: boolean;
  transfer: PublicRegistrationTransfer | null;
}

export interface PublicRegistrationView {
  id: string;
  status: RegistrationStatusName;
  event: { slug: string; name: string; nameEn: string | null };
  subEvent: { code: string; name: string; nameEn: string | null };
  players: PublicPlayerLookupItem[];
  /** Visitors only learn that BTC will review; the eligibility codes and messages stay admin-side. */
  needsReview: boolean;
  note: string | null;
  entryWithdrawn: boolean;
  byMe: boolean;
  canCancel: boolean;
  payment: PublicRegistrationPayment | null;
  /** The partner the registrant typed while BTC has not linked a profile; name and club only. Registrant side only. */
  proposedPartner: { name: string; club: string | null } | null;
  /** Why a CANCELLED registration ended; null for other statuses and legacy rows. */
  cancelReason: RegistrationCancelReasonName | null;
  /** The registrant's own answers (may hold a phone number); [] for everyone else, never public. */
  answers: RegistrationAnswer[];
  createdAt: string;
  decidedAt: string | null;
}

export interface PublicRegistrationSubEvent {
  id: string;
  code: string;
  name: string;
  nameEn: string | null;
  competitorKind: 'SINGLES' | 'DOUBLES' | 'TEAM';
  genderRule: 'MEN' | 'WOMEN' | 'MIXED' | 'OPEN';
  open: boolean;
  /** Entry fee in VND, per entry (a pair pays once); 0 = free. */
  feeVnd: number;
}

export interface PublicRegistrationContext {
  event: {
    slug: string;
    name: string;
    nameEn: string | null;
    timezone: string;
    registration: PublicRegistrationWindow | null;
    /** Hours to pay after submitting before an unpaid request auto-cancels. */
    paymentDeadlineHours: number;
  };
  windowState: RegistrationWindowState;
  subEvents: PublicRegistrationSubEvent[];
  /** The organizer's questions for this event, in display order. */
  questions: RegistrationQuestion[];
  myPlayers: PublicPlayerLookupItem[];
}

/** A match of one of the caller's approved players; `forPlayerIds` lists which of them are on it. */
export interface PublicAccountMatch extends PublicPlayerResult {
  forPlayerIds: string[];
}

/** LIVE and upcoming first, then recent results, in server order. Private to the signed-in caller. */
export interface PublicAccountMatches {
  items: PublicAccountMatch[];
}

/** Receiving account and VietQR of a membership payment code; present only while the year is unpaid and a code exists. */
export type PublicMembershipTransfer = PublicRegistrationTransfer;

/** One owned player in the current membership year. `NONE` = no row yet. */
export interface PublicMembershipView {
  player: PublicPlayerLookupItem;
  year: number;
  status: 'NONE' | 'PENDING' | 'PAID' | 'WAIVED';
  /** The year's fee: the row's snapshot, or the current setting while there is no row. */
  amountVnd: number;
  paidAt: string | null;
  /** Memo code once one was issued for this year. */
  code: string | null;
  /** True while a code can be asked for (unpaid, fee above 0, bank configured, none issued yet). */
  canRequestCode: boolean;
  transfer: PublicMembershipTransfer | null;
}
