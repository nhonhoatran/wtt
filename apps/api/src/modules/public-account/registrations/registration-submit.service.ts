import { Injectable } from '@nestjs/common';
import { lockPublicUserForUpdate, lockSubEvent, ownedPlayerIds, subEventsWithLockedDraw, type Prisma } from '@kamito/db';
import { PUBLIC_REGISTRATION_PENDING_MAX, REGISTRATION_FLAG_DUPLICATE_PENDING, registrationWindowState, type CreateRegistrationBody, type PublicRegistrationView } from '@kamito/shared';
import { AuditService } from '../../../common/audit/audit.service.js';
import { EntryEligibilityService, type EntryIssue, type SubEventRules } from '../../entries/entry-eligibility.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { lookupVisiblePlayerWhere } from '../common/player-lookup-visibility.js';
import { rethrowEligibilityForVisitor, visitorError } from '../common/visitor-errors.js';
import { REGISTRATION_VIEW_SELECT, toRegistrationView } from './public-registration-view.js';

type Tx = Prisma.TransactionClient;

@Injectable()
export class RegistrationSubmitService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly eligibility: EntryEligibilityService,
  ) {}

  /**
   * Stores a PENDING request; no Entry/Competitor/Pair is created. Lock order: PublicUser, SubEvent, Player (share), insert.
   * Every call into the admin eligibility path is wrapped so no message text (names, ages) reaches the visitor.
   */
  async submit(userId: string, body: CreateRegistrationBody): Promise<{ data: PublicRegistrationView }> {
    const ids = [...new Set(body.playerIds)];
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockPublicUserForUpdate(tx, userId))) throw visitorError('UNAUTHORIZED');
      await lockSubEvent(tx, body.subEventId);
      const subEvent = await this.openSubEvent(tx, body.subEventId);

      const owned = await ownedPlayerIds(tx, userId);
      await this.assertPlayersUsable(tx, ids, owned);
      const players = await this.eligibility.loadPlayers(tx, body.playerIds).catch(rethrowEligibilityForVisitor);
      if (!ids.some((id) => owned.includes(id))) throw visitorError('PLAYER_NOT_OWNED');

      const duplicatePending = await this.assertRoom(tx, userId, subEvent.id, ids);
      const issues: EntryIssue[] = await this.eligibility.assess(tx, subEvent, players).catch(rethrowEligibilityForVisitor);
      const flags: { code: string; playerId?: string }[] = issues.map(({ code, playerId }) => ({ code, ...(playerId ? { playerId } : {}) }));
      if (duplicatePending) flags.push({ code: REGISTRATION_FLAG_DUPLICATE_PENDING });

      const [playerAId, playerBId] = [...ids].sort();
      const row = await tx.registration.create({
        data: { registrantId: userId, subEventId: subEvent.id, playerAId: playerAId!, playerBId: playerBId ?? null, locale: body.locale, flags },
        select: REGISTRATION_VIEW_SELECT,
      });
      await this.audit.record(
        {
          action: 'registration.create',
          entity: 'Registration',
          entityId: row.id,
          after: { subEventId: subEvent.id, playerIds: [playerAId, ...(playerBId ? [playerBId] : [])], flagCodes: flags.map((flag) => flag.code) },
          actorPublicUserId: userId,
        },
        tx,
      );
      return { data: toRegistrationView(row, userId, new Set(owned)) };
    });
  }

  /** Sub-event must exist, belong to a published live event, sit inside the window and have no published draw. */
  private async openSubEvent(tx: Tx, subEventId: string): Promise<SubEventRules> {
    const subEvent = await this.eligibility.loadSubEvent(tx, subEventId).catch(() => {
      throw visitorError('SUB_EVENT_NOT_FOUND');
    });
    const event = await tx.event.findUniqueOrThrow({
      where: { id: subEvent.eventId },
      select: { publishStatus: true, isCancelled: true, registrationOpensAt: true, registrationClosesAt: true },
    });
    const window = event.registrationOpensAt && event.registrationClosesAt ? { opensAt: event.registrationOpensAt, closesAt: event.registrationClosesAt } : null;
    const closed =
      event.publishStatus !== 'PUBLISHED' ||
      event.isCancelled ||
      registrationWindowState(window, new Date()) !== 'OPEN' ||
      (await subEventsWithLockedDraw(tx, [subEvent.id])).length > 0;
    if (closed) throw visitorError('REGISTRATION_CLOSED');
    return subEvent;
  }

  /** A player is nameable when publicly visible or owned by the caller (an approved new profile stays private). */
  private async assertPlayersUsable(tx: Tx, ids: string[], owned: string[]): Promise<void> {
    const found = await tx.player.count({ where: { id: { in: ids }, OR: [lookupVisiblePlayerWhere(), { id: { in: owned } }] } });
    if (found !== ids.length) throw visitorError('PLAYER_NOT_FOUND');
  }

  /** Blocks the caller's own duplicate; returns true when another registrant already has a PENDING request for one of the players (admin flag only). */
  private async assertRoom(tx: Tx, userId: string, subEventId: string, ids: string[]): Promise<boolean> {
    if ((await tx.registration.count({ where: { registrantId: userId, status: 'PENDING' } })) >= PUBLIC_REGISTRATION_PENDING_MAX) {
      throw visitorError('REGISTRATION_LIMIT');
    }
    const named = { subEventId, status: 'PENDING' as const, OR: [{ playerAId: { in: ids } }, { playerBId: { in: ids } }] };
    if (await tx.registration.findFirst({ where: { ...named, registrantId: userId }, select: { id: true } })) throw visitorError('REGISTRATION_EXISTS');
    return (await tx.registration.count({ where: { ...named, registrantId: { not: userId } } })) > 0;
  }
}
