import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { lockPublicUserForUpdate, lockSubEvent, ownedPlayerIds, subEventsWithLockedDraw, type Prisma } from '@kamito/db';
import { paymentSettings, PUBLIC_REGISTRATION_PENDING_MAX, REGISTRATION_FLAG_DUPLICATE_PENDING, REGISTRATION_FLAG_PROPOSED_PARTNER, registrationWindowState, type CreateRegistrationBody, type ProposedPartnerBody, type PublicRegistrationView, type RegistrationQuestion } from '@kamito/shared';
import { AuditService } from '../../../common/audit/audit.service.js';
import { EntryEligibilityService, type EligiblePlayer, type EntryIssue, type SubEventRules } from '../../entries/entry-eligibility.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AppSettingsService } from '../../settings/app-settings.service.js';
import { lookupVisiblePlayerWhere } from '../common/player-lookup-visibility.js';
import { rethrowEligibilityForVisitor, visitorError } from '../common/visitor-errors.js';
import { REGISTRATION_VIEW_SELECT, toRegistrationView } from './public-registration-view.js';
import { readEventQuestions } from '../../events/stored-registration-questions.js';
import { validateAnswers } from './registration-answers.js';
import { allocatePaymentCode } from './registration-payment-code.js';
import { RegistrationPaymentContextService } from './registration-payment-context.service.js';

type Tx = Prisma.TransactionClient;
const HOUR_MS = 3_600_000;

const birthDateOf = (partner: ProposedPartnerBody) => new Date(`${partner.birthDate}T00:00:00.000Z`);

/** Players the membership gate leaves to approval: the typed partner and any player the visitor does not own (their membership must not be probed from here). */
const membershipSkipIds = (ids: string[], owned: string[], typedId?: string): string[] => [...ids.filter((id) => !owned.includes(id)), ...(typedId ? [typedId] : [])];

function typedPartnerAsPlayer(partner: ProposedPartnerBody): EligiblePlayer {
  const birthDate = birthDateOf(partner);
  return { id: randomUUID(), fullName: partner.fullName, gender: partner.gender, birthDate, birthYear: birthDate.getUTCFullYear() };
}

/** Columns of the typed partner; gender and birth date live only while the row is PENDING (SQL CHECK). */
function partnerColumns(partner: ProposedPartnerBody | undefined) {
  if (!partner) return {};
  return { partnerFullName: partner.fullName, partnerGender: partner.gender, partnerBirthDate: birthDateOf(partner), partnerClub: partner.club ?? null };
}

@Injectable()
export class RegistrationSubmitService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly eligibility: EntryEligibilityService,
    private readonly paymentContext: RegistrationPaymentContextService,
    private readonly settings: AppSettingsService,
  ) {}

  /**
   * Stores a PENDING request; no Entry/Competitor/Pair is created. Lock order: PublicUser, SubEvent, Player (share), insert.
   * Every call into the admin eligibility path is wrapped so no message text (names, ages) reaches the visitor.
   */
  async submit(userId: string, body: CreateRegistrationBody): Promise<{ data: PublicRegistrationView }> {
    const ids = [...new Set(body.playerIds)];
    const [payment, memoPrefix] = await Promise.all([this.paymentContext.load(), this.settings.get(paymentSettings.paymentMemoPrefix)]);
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockPublicUserForUpdate(tx, userId))) throw visitorError('UNAUTHORIZED');
      await lockSubEvent(tx, body.subEventId);
      const { subEvent, paymentDeadlineHours, questions } = await this.openSubEvent(tx, body.subEventId);
      if (subEvent.discipline.competitorKind === 'TEAM') throw visitorError('TEAM_REGISTRATION_UNSUPPORTED');
      if (body.partner && subEvent.discipline.competitorKind !== 'DOUBLES') throw visitorError('VALIDATION_FAILED', { fields: { partner: 'invalid' } });
      const { answers, errors } = validateAnswers(questions, body.answers);
      if (Object.keys(errors).length) throw visitorError('VALIDATION_FAILED', { fields: errors });
      const feeVnd = subEvent.entryFeeVnd;
      // Fail closed: a fee without a receiving account would leave the visitor owing money with no way to pay.
      if (feeVnd > 0 && !payment.bank) throw visitorError('PAYMENT_UNAVAILABLE');

      const owned = await ownedPlayerIds(tx, userId);
      await this.assertPlayersUsable(tx, ids, owned);
      const players = await this.eligibility.loadPlayers(tx, body.playerIds).catch(rethrowEligibilityForVisitor);
      if (!ids.some((id) => owned.includes(id))) throw visitorError('PLAYER_NOT_OWNED');

      const duplicatePending = await this.assertRoom(tx, userId, subEvent.id, ids, feeVnd > 0 ? owned : null);
      // The typed partner has no Player row: it is assessed as a plain object under a throwaway id, and its issues are stored without a playerId.
      const typed = body.partner ? typedPartnerAsPlayer(body.partner) : null;
      const issues: EntryIssue[] = await this.eligibility.assess(tx, subEvent, typed ? [...players, typed] : players, undefined, { membershipSkipIds: membershipSkipIds(ids, owned, typed?.id) }).catch(rethrowEligibilityForVisitor);
      const flags: { code: string; playerId?: string }[] = issues.map(({ code, playerId }) => ({ code, ...(playerId && playerId !== typed?.id ? { playerId } : {}) }));
      if (typed) flags.push({ code: REGISTRATION_FLAG_PROPOSED_PARTNER });
      if (duplicatePending) flags.push({ code: REGISTRATION_FLAG_DUPLICATE_PENDING });

      const [playerAId, playerBId] = [...ids].sort();
      // Snapshot: a later fee edit never changes what this row owes.
      const owing =
        feeVnd > 0 ? { feeVnd, paymentCode: await allocatePaymentCode(tx, memoPrefix), paymentDueAt: new Date(Date.now() + paymentDeadlineHours * HOUR_MS) } : {};
      const row = await tx.registration.create({
        data: { registrantId: userId, subEventId: subEvent.id, playerAId: playerAId!, playerBId: playerBId ?? null, locale: body.locale, flags, ...owing, ...partnerColumns(body.partner), ...(answers.length ? { answers: answers.map((answer) => ({ ...answer })) } : {}) },
        select: REGISTRATION_VIEW_SELECT,
      });
      await this.audit.record(
        {
          action: 'registration.create',
          entity: 'Registration',
          entityId: row.id,
          after: { subEventId: subEvent.id, playerIds: [playerAId, ...(playerBId ? [playerBId] : [])], flagCodes: flags.map((flag) => flag.code), feeVnd, answerCount: answers.length, ...(typed ? { proposedPartner: true } : {}) },
          actorPublicUserId: userId,
        },
        tx,
      );
      return { data: toRegistrationView(row, userId, new Set(owned), payment) };
    });
  }

  /** Sub-event must exist, belong to a published live event, sit inside the window and have no published draw. */
  private async openSubEvent(tx: Tx, subEventId: string): Promise<{ subEvent: SubEventRules; paymentDeadlineHours: number; questions: RegistrationQuestion[] }> {
    const subEvent = await this.eligibility.loadSubEvent(tx, subEventId).catch(() => {
      throw visitorError('SUB_EVENT_NOT_FOUND');
    });
    const event = await tx.event.findUniqueOrThrow({
      where: { id: subEvent.eventId },
      select: { publishStatus: true, isCancelled: true, registrationOpensAt: true, registrationClosesAt: true, paymentDeadlineHours: true, registrationQuestions: true },
    });
    const window = event.registrationOpensAt && event.registrationClosesAt ? { opensAt: event.registrationOpensAt, closesAt: event.registrationClosesAt } : null;
    const closed =
      event.publishStatus !== 'PUBLISHED' ||
      event.isCancelled ||
      registrationWindowState(window, new Date()) !== 'OPEN' ||
      (await subEventsWithLockedDraw(tx, [subEvent.id])).length > 0;
    if (closed) throw visitorError('REGISTRATION_CLOSED');
    return { subEvent, paymentDeadlineHours: event.paymentDeadlineHours, questions: readEventQuestions(subEvent.eventId, event.registrationQuestions) };
  }

  /** A player is nameable when publicly visible or owned by the caller (an approved new profile stays private). */
  private async assertPlayersUsable(tx: Tx, ids: string[], owned: string[]): Promise<void> {
    const found = await tx.player.count({ where: { id: { in: ids }, OR: [lookupVisiblePlayerWhere(), { id: { in: owned } }] } });
    if (found !== ids.length) throw visitorError('PLAYER_NOT_FOUND');
  }

  /**
   * Blocks the caller's own duplicate; returns true when another registrant already has a PENDING request for one of the players (admin flag only).
   * On a fee sub-event (`ownedIds` given) a row the caller can already see through a player they own counts as their own, so a pair pays once.
   */
  private async assertRoom(tx: Tx, userId: string, subEventId: string, ids: string[], ownedIds: string[] | null): Promise<boolean> {
    if ((await tx.registration.count({ where: { registrantId: userId, status: 'PENDING' } })) >= PUBLIC_REGISTRATION_PENDING_MAX) {
      throw visitorError('REGISTRATION_LIMIT');
    }
    const named = { subEventId, status: 'PENDING' as const, OR: [{ playerAId: { in: ids } }, { playerBId: { in: ids } }] };
    const mine = ownedIds ? { OR: [{ registrantId: userId }, { playerAId: { in: ownedIds } }, { playerBId: { in: ownedIds } }] } : { registrantId: userId };
    if (await tx.registration.findFirst({ where: { AND: [named, mine] }, select: { id: true } })) throw visitorError('REGISTRATION_EXISTS');
    return (await tx.registration.count({ where: { ...named, registrantId: { not: userId } } })) > 0;
  }
}
