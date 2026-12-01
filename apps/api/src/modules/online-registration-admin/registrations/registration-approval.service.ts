import { ConflictException, Injectable } from '@nestjs/common';
import { lockApprovedClaimsForShare, lockPlayersForShare, lockRegistrationForUpdate, lockSubEvent, ownedPlayerIds, subEventsWithLockedDraw } from '@kamito/db';
import type { RegistrationApproveBody, UserRoleName } from '@kamito/shared';
import { AuditService } from '../../../common/audit/audit.service.js';
import { AccountNoticeEnqueueService } from '../../account-notices/account-notice-enqueue.service.js';
import { EntryCreationService } from '../../entries/entry-creation.service.js';
import { DRAFT_DRAW_WARNING, mapSeedConflict } from '../../entries/entry-errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrationNotFound, registrationNotPending } from './registration-rejection.service.js';

@Injectable()
export class RegistrationApprovalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly creation: EntryCreationService,
    private readonly notices: AccountNoticeEnqueueService,
  ) {}

  /** Lock order SubEvent -> Player (share) -> registrant's approved claims (share) -> Registration, then the shared entry-creation body. */
  async approve(id: string, body: RegistrationApproveBody, admin: { id: string; role: UserRoleName }) {
    const probe = await this.prisma.registration.findUnique({ where: { id }, select: { subEventId: true, playerAId: true, playerBId: true, registrantId: true } });
    if (!probe) throw registrationNotFound();
    const playerIds = [probe.playerAId, ...(probe.playerBId ? [probe.playerBId] : [])];
    const reviewedAt = new Date();
    try {
      const done = await this.prisma.$transaction(async (tx) => {
        await lockSubEvent(tx, probe.subEventId);
        if ((await subEventsWithLockedDraw(tx, [probe.subEventId])).length) {
          throw new ConflictException({ code: 'SUB_EVENT_DRAW_LOCKED', message: 'Nội dung đã có nhánh đấu công bố, không thể duyệt thêm' });
        }
        await lockPlayersForShare(tx, playerIds);
        await lockApprovedClaimsForShare(tx, probe.registrantId);
        if (!(await lockRegistrationForUpdate(tx, id))) throw registrationNotFound();
        const row = await tx.registration.findUniqueOrThrow({ where: { id } });
        const samePlayers = row.playerAId === probe.playerAId && row.playerBId === probe.playerBId;
        if (row.status !== 'PENDING' || row.subEventId !== probe.subEventId || !samePlayers) throw registrationNotPending();
        if (row.feeVnd > 0 && !row.paidAt) {
          throw new ConflictException({ code: 'PAYMENT_NOT_CONFIRMED', message: 'Chưa xác nhận đã nhận lệ phí' });
        }
        const owned = new Set(await ownedPlayerIds(tx, probe.registrantId));
        if (!playerIds.some((playerId) => owned.has(playerId))) {
          throw new ConflictException({ code: 'REGISTRANT_NOT_OWNER', message: 'Tài khoản đăng ký không còn liên kết với VĐV trong yêu cầu' });
        }
        const created = await this.creation.createInTx(
          tx,
          probe.subEventId,
          { playerIds, stage: 'MAIN', quotaType: 'DIRECT', seed: null, notes: null, overrideReason: body.overrideReason },
          admin.role,
        );
        await tx.registration.update({
          where: { id },
          data: { status: 'APPROVED', entryId: created.view.id, decisionNote: body.note ?? null, reviewedById: admin.id, reviewedAt },
        });
        await this.audit.record(
          {
            action: 'registration.approve',
            entity: 'Registration',
            entityId: id,
            before: { status: 'PENDING' },
            after: { status: 'APPROVED', entryId: created.view.id, subEventId: probe.subEventId },
            reason: body.note,
          },
          tx,
        );
        const draft = await tx.draw.count({ where: { subEventId: probe.subEventId, status: 'DRAFT' } });
        return { created, entryId: created.view.id, draft: draft > 0 };
      });
      const warnings = await this.creation.afterCommit(done.created);
      if (done.draft) warnings.push(DRAFT_DRAW_WARNING);
      warnings.push(...(await this.notices.enqueue('REGISTRATION', id)));
      return { data: { id, status: 'APPROVED' as const, entryId: done.entryId, reviewedAt: reviewedAt.toISOString() }, warnings };
    } catch (error) {
      throw mapSeedConflict(error, null);
    }
  }
}
