import { z } from 'zod';
import { isRealCalendarDate } from './public-account-contract.js';
import { MEMBERSHIP_BULK_MAX, MEMBERSHIP_NOTE_MAX, MEMBERSHIP_NOTE_MIN, MEMBERSHIP_YEAR_MAX, MEMBERSHIP_YEAR_MIN, type MembershipDisplayStatus } from './membership.js';
import { isSafeText, UNSAFE_TEXT_MESSAGE } from './safe-text.js';

/** Admin membership endpoints; base `/api/v1/admin/memberships`. */

const year = z.number().int().min(MEMBERSHIP_YEAR_MIN).max(MEMBERSHIP_YEAR_MAX);
const note = z.string().trim().min(MEMBERSHIP_NOTE_MIN).max(MEMBERSHIP_NOTE_MAX).refine(isSafeText, UNSAFE_TEXT_MESSAGE);

/** `paidAt` is a calendar day in Vietnam time; absent means today. */
export const membershipPaidBody = z.object({
  playerId: z.uuid(),
  year,
  paidAt: z.string().refine(isRealCalendarDate, 'Ngày đóng phải có dạng YYYY-MM-DD').optional(),
  note: note.optional(),
});
export const membershipWaiveBody = z.object({ playerId: z.uuid(), year, note });
export const membershipUndoBody = z.object({ playerId: z.uuid(), year });
export const membershipCancelCodeBody = z.object({ playerId: z.uuid(), year });
export const membershipBulkBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('PAID'), year, playerIds: z.array(z.uuid()).min(1).max(MEMBERSHIP_BULK_MAX), note: note.optional() }),
  z.object({ action: z.literal('WAIVED'), year, playerIds: z.array(z.uuid()).min(1).max(MEMBERSHIP_BULK_MAX), note }),
]);

/** One player-year line of the admin list. */
export interface AdminMembershipRow {
  playerId: string;
  playerCode: string;
  fullName: string;
  year: number;
  status: MembershipDisplayStatus;
  amountVnd: number | null;
  /** The current fee setting: what a row without an amount would be snapshotted at. */
  feeVnd: number;
  paidAt: string | null;
  paymentCode: string | null;
  note: string | null;
}

export interface AdminMembershipBulkResult {
  changed: number;
  unchanged: number;
  /** Rows already decided the other way (PAID vs WAIVED): left alone, "Hoàn tác" first. */
  skipped: number;
}

/** Visitor code request: the year defaults to the current one; the API only accepts the years the account section lists. */
export const membershipCodeRequestBody = z.object({ year: year.optional() });
