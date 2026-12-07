import { ConflictException, Injectable } from '@nestjs/common';
import { lockApprovedClaimsForShare, lockPlayersForShare, lockRegistrationForUpdate, lockSubEvent, ownedPlayerIds, subEventsWithLockedDraw } from '@kamito/db';
import type { RegistrationApproveBody, UserRoleName } from '@kamito/shared';
import { AuditService } from '../../../common/audit/audit.service.js';
import { AccountNoticeEnqueueService } from '../../account-notices/account-notice-enqueue.service.js';
import { EntryCreationService } from '../../entries/entry-creation.service.js';
import { DRAFT_DRAW_WARNING, mapSeedConflict } from '../../entries/entry-errors.js';
import { mapPlayerSlugConflict, PlayerCreationService } from '../../players/player-creation.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { partnerDecisionRequired, partnerLockIds, partnerNotProposed, planPartnerDecision, resolvePartner, type ResolvedPartner } from './registration-partner-decision.js';
import { registrationNotFound, registrationNotPending } from './registration-rejection.service.js';

@Injectable()
export class RegistrationApprovalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly creation: EntryCreationService,
    private readonly notices: AccountNoticeEnqueueService,
    private readonly playerCreation: PlayerCreationService,
  ) {}

  /**
   * Lock order SubEvent -> Player (share) -> registrant's approved claims (share) -> Registration, then the shared entry-creation body.
   * A typed partner needs a decision in the body: link an existing profile (share-locked with the others) or create a private one (after the row lock).
   */
  async approve(id: string, body: RegistrationApproveBody, admin: { id: string; role: UserRoleName }) {
    const probe = await this.prisma.registration.findUnique({
      where: { id },
      select: { status: true, subEventId: true, playerAId: true, playerBId: true, registrantId: true, partnerFullName: true },
    });
    if (!probe) throw registrationNotFound();
    if (probe.status !== 'PENDING') throw registrationNotPending();
    const proposed = probe.partnerFullName !== null && probe.playerBId === null;
    if (proposed && !body.partner) throw partnerDecisionRequired();
    if (!proposed && body.partner) throw partnerNotProposed();
    const plan = body.partner ? await planPartnerDecision(this.playerCreation, body.partner, admin.role) : null;
    const playerIds = [probe.playerAId, ...(probe.playerBId ? [probe.playerBId] : [])];
    const reviewedAt = new Date();
    try {
      const done = await this.prisma.$transaction(async (tx) => {
        await lockSubEvent(tx, probe.subEventId);
        if ((await subEventsWithLockedDraw(tx, [probe.subEventId])).length) {
          throw new ConflictException({ code: 'SUB_EVENT_DRAW_LOCKED', message: 'Nội dung đã có nhánh đấu công bố, không thể duyệt thêm' });
        }
        await lockPlayersForShare(tx, [...playerIds, ...partnerLockIds(plan)]);
        await lockApprovedClaimsForShare(tx, probe.registrantId);
        if (!(await lockRegistrationForUpdate(tx, id))) throw registrationNotFound();
        const row = await tx.registration.findUniqueOrThrow({ where: { id } });
        const samePlayers = row.playerAId === probe.playerAId && row.playerBId === probe.playerBId;
        if (row.status !== 'PENDING' || row.subEventId !== probe.subEventId || !samePlayers) throw registrationNotPending();
        if (row.feeVnd > 0 && !row.paidAt) {
          throw new ConflictException({ code: 'PAYMENT_NOT_CONFIRMED', message: 'Chưa xác nhận đã nhận tiền' });
        }
        const owned = new Set(await ownedPlayerIds(tx, probe.registrantId));
        if (!playerIds.some((playerId) => owned.has(playerId))) {
          throw new ConflictException({ code: 'REGISTRANT_NOT_OWNER', message: 'Tài khoản đăng ký không còn liên kết với VĐV trong yêu cầu' });
        }
        const partner: ResolvedPartner | null = plan ? await resolvePartner(tx, this.playerCreation, plan) : null;
        // The pair CHECK needs playerAId < playerBId.
        const pair = partner ? [probe.playerAId, partner.playerId].sort() : playerIds;
        const created = await this.creation.createInTx(
          tx,
          probe.subEventId,
          { playerIds: pair, stage: 'MAIN', quotaType: 'DIRECT', seed: null, notes: null, overrideReason: body.overrideReason },
          admin.role,
          // A profile created by this approval cannot hold a membership yet: the gate says so instead of "pay or get waived".
          { newPlayerIds: partner?.via === 'CREATED' ? [partner.playerId] : [] },
        );
        await tx.registration.update({
          where: { id },
          data: {
            status: 'APPROVED',
            entryId: created.view.id,
            decisionNote: body.note ?? null,
            reviewedById: admin.id,
            reviewedAt,
            // The typed partner gender and birth date never outlive the decision (SQL CHECK); the name stays as history.
            ...(partner ? { playerAId: pair[0]!, playerBId: pair[1]!, partnerGender: null, partnerBirthDate: null } : {}),
          },
        });
        await this.audit.record(
          {
            action: 'registration.approve',
            entity: 'Registration',
            entityId: id,
            before: { status: 'PENDING' },
            after: { status: 'APPROVED', entryId: created.view.id, subEventId: probe.subEventId, ...(partner ? { partner: partner.via, partnerPlayerId: partner.playerId } : {}) },
            reason: body.note,
          },
          tx,
        );
        const draft = await tx.draw.count({ where: { subEventId: probe.subEventId, status: 'DRAFT' } });
        return { created, entryId: created.view.id, draft: draft > 0, createdSlug: partner?.createdSlug };
      });
      const warnings = await this.creation.afterCommit(done.created);
      if (done.createdSlug) warnings.push(...(await this.playerCreation.afterCommit(done.createdSlug)));
      if (done.draft) warnings.push(DRAFT_DRAW_WARNING);
      warnings.push(...(await this.notices.enqueue('REGISTRATION', id)));
      return { data: { id, status: 'APPROVED' as const, entryId: done.entryId, reviewedAt: reviewedAt.toISOString() }, warnings };
    } catch (error) {
      // A slug race only exists when this approval created a Player; every other unique conflict keeps its own mapping.
      const mapped = mapSeedConflict(error, null);
      throw plan?.kind === 'CREATE' ? mapPlayerSlugConflict(mapped) : mapped;
    }
  }
}
