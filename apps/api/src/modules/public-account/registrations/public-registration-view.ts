import type { Prisma } from '@kamito/db';
import { REGISTRATION_FLAG_DUPLICATE_PENDING, toAnswers, REGISTRATION_FLAG_PROPOSED_PARTNER, type PublicPlayerLookupItem, type PublicRegistrationView } from '@kamito/shared';
import { subEventNames } from '../../public-competition/public-bracket.serializer.js';
import { PLAYER_BRIEF_SELECT, toPlayerBrief } from '../common/public-player-brief.js';
import { buildPaymentView, type PaymentViewContext } from './registration-payment-view.js';

export const REGISTRATION_VIEW_SELECT = {
  id: true,
  status: true,
  registrantId: true,
  playerAId: true,
  playerBId: true,
  flags: true,
  decisionNote: true,
  createdAt: true,
  reviewedAt: true,
  cancelledAt: true,
  cancelReason: true,
  feeVnd: true,
  paymentCode: true,
  paymentDueAt: true,
  paidAt: true,
  refundedAt: true,
  receiptUploadedAt: true,
  partnerFullName: true,
  partnerClub: true,
  answers: true,
  playerA: { select: PLAYER_BRIEF_SELECT },
  playerB: { select: PLAYER_BRIEF_SELECT },
  entry: { select: { status: true } },
  subEvent: {
    select: {
      code: true,
      name: true,
      nameEn: true,
      discipline: { select: { name: true, nameEn: true } },
      category: { select: { name: true, nameEn: true } },
      event: { select: { slug: true, name: true, nameEn: true } },
    },
  },
} satisfies Prisma.RegistrationSelect;

export type RegistrationViewRow = Prisma.RegistrationGetPayload<{ select: typeof REGISTRATION_VIEW_SELECT }>;

/**
 * Only flags about the caller's own players or player-independent ones (CAPACITY) count; a partner-only issue would leak the
 * partner's age/gender, and DUPLICATE_PENDING would leak that someone else named the player.
 */
function needsReview(flags: Prisma.JsonValue, ownedIds: ReadonlySet<string>): boolean {
  if (!Array.isArray(flags)) return false;
  return flags.some((flag) => {
    if (!flag || typeof flag !== 'object' || Array.isArray(flag) || flag.code === REGISTRATION_FLAG_DUPLICATE_PENDING || flag.code === REGISTRATION_FLAG_PROPOSED_PARTNER) return false;
    return typeof flag.playerId !== 'string' || ownedIds.has(flag.playerId);
  });
}

/** Whitelist mapping: flags collapse to a boolean, partners show public name/club only, the registrant's contact never appears. */
export function toRegistrationView(row: RegistrationViewRow, callerId: string, ownedIds: ReadonlySet<string>, payment: PaymentViewContext): PublicRegistrationView {
  const players: PublicPlayerLookupItem[] = [row.playerA, ...(row.playerB ? [row.playerB] : [])].map(toPlayerBrief);
  const byMe = row.registrantId === callerId;
  const owns = ownedIds.has(row.playerAId) || (row.playerBId !== null && ownedIds.has(row.playerBId));
  const decidedAt = row.reviewedAt ?? row.cancelledAt;
  return {
    id: row.id,
    status: row.status,
    event: { slug: row.subEvent.event.slug, name: row.subEvent.event.name, nameEn: row.subEvent.event.nameEn },
    subEvent: { code: row.subEvent.code, ...subEventNames(row.subEvent) },
    players,
    needsReview: needsReview(row.flags, ownedIds),
    note: row.decisionNote,
    entryWithdrawn: row.entry?.status === 'WITHDRAWN',
    byMe,
    canCancel: row.status === 'PENDING' && (byMe || owns),
    payment: buildPaymentView(row, payment, byMe || owns),
    // Only the typist sees the typed name; gender and birth date are never selected here.
    proposedPartner: byMe && row.status === 'PENDING' && row.partnerFullName && !row.playerB ? { name: row.partnerFullName, club: row.partnerClub } : null,
    cancelReason: row.cancelReason,
    // Phone numbers and free text: the typist only, not a partner who merely owns a player on the row.
    answers: byMe ? toAnswers(row.answers) : [],
    createdAt: row.createdAt.toISOString(),
    decidedAt: decidedAt ? decidedAt.toISOString() : null,
  };
}
