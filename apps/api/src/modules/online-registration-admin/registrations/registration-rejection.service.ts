import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { lockRegistrationForUpdate } from '@kamito/db';
import type { RegistrationRejectBody } from '@kamito/shared';
import { AuditService } from '../../../common/audit/audit.service.js';
import { AccountNoticeEnqueueService } from '../../account-notices/account-notice-enqueue.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export const registrationNotFound = () => new NotFoundException({ code: 'REGISTRATION_NOT_FOUND', message: 'Không tìm thấy yêu cầu đăng ký' });
export const registrationNotPending = () => new ConflictException({ code: 'REGISTRATION_NOT_PENDING', message: 'Yêu cầu đăng ký không còn ở trạng thái chờ duyệt' });

@Injectable()
export class RegistrationRejectionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notices: AccountNoticeEnqueueService,
  ) {}

  /** Allowed whatever the draw or the window says; only the row lock is taken. A typed partner loses gender and birth date here (SQL CHECK). */
  async reject(id: string, body: RegistrationRejectBody, adminId: string) {
    const reviewedAt = new Date();
    const refundNeeded = await this.prisma.$transaction(async (tx) => {
      if (!(await lockRegistrationForUpdate(tx, id))) throw registrationNotFound();
      const row = await tx.registration.findUniqueOrThrow({ where: { id }, select: { status: true, subEventId: true, paidAt: true } });
      if (row.status !== 'PENDING') throw registrationNotPending();
      await tx.registration.update({ where: { id }, data: { status: 'REJECTED', decisionNote: body.note ?? null, reviewedById: adminId, reviewedAt, partnerGender: null, partnerBirthDate: null } });
      await this.audit.record(
        { action: 'registration.reject', entity: 'Registration', entityId: id, before: { status: 'PENDING' }, after: { status: 'REJECTED', subEventId: row.subEventId, refundNeeded: row.paidAt !== null }, reason: body.note },
        tx,
      );
      return row.paidAt !== null;
    });
    const warnings = await this.notices.enqueue('REGISTRATION', id);
    return { data: { id, status: 'REJECTED' as const, entryId: null, reviewedAt: reviewedAt.toISOString(), refundNeeded }, warnings };
  }
}
