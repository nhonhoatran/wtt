import { Injectable } from '@nestjs/common';
import { lockRegistrationForUpdate, ownedPlayerIds } from '@kamito/db';
import type { PublicRegistrationView } from '@kamito/shared';
import { AuditService } from '../../../common/audit/audit.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { visitorError } from '../common/visitor-errors.js';
import { REGISTRATION_VIEW_SELECT, toRegistrationView } from './public-registration-view.js';
import { RegistrationPaymentContextService } from './registration-payment-context.service.js';

/** A typed partner keeps only name and club once the request leaves PENDING (SQL CHECK). */
const ERASED_PARTNER_DATA = { partnerGender: null, partnerBirthDate: null } as const;

@Injectable()
export class RegistrationCancelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly paymentContext: RegistrationPaymentContextService,
  ) {}

  /** The registrant or an owner of a named player may cancel while PENDING (a paid row then derives REFUND_NEEDED); anyone else sees 404. */
  async cancel(id: string, userId: string): Promise<{ data: PublicRegistrationView }> {
    const payment = await this.paymentContext.load();
    return this.prisma.$transaction(async (tx) => {
      const owned = await ownedPlayerIds(tx, userId);
      const visible = await tx.registration.findFirst({
        where: { id, OR: [{ registrantId: userId }, { playerAId: { in: owned } }, { playerBId: { in: owned } }] },
        select: { id: true },
      });
      if (!visible) throw visitorError('REGISTRATION_NOT_FOUND');

      if (!(await lockRegistrationForUpdate(tx, id))) throw visitorError('REGISTRATION_NOT_FOUND');
      // Compare-and-set under the row lock: an approval or earlier cancel that won leaves nothing to update.
      const changed = await tx.registration.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: 'REGISTRANT', ...ERASED_PARTNER_DATA } });
      if (changed.count === 0) throw visitorError('REGISTRATION_NOT_PENDING');

      await this.audit.record(
        { action: 'registration.cancel', entity: 'Registration', entityId: id, before: { status: 'PENDING' }, after: { status: 'CANCELLED' }, actorPublicUserId: userId },
        tx,
      );
      const row = await tx.registration.findUniqueOrThrow({ where: { id }, select: REGISTRATION_VIEW_SELECT });
      return { data: toRegistrationView(row, userId, new Set(owned), payment) };
    });
  }
}
