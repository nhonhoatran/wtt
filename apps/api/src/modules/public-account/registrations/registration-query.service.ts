import { Injectable } from '@nestjs/common';
import { ownedPlayerIds } from '@kamito/db';
import { PUBLIC_ACCOUNT_LIST_MAX, type PublicRegistrationView } from '@kamito/shared';
import { PrismaService } from '../../prisma/prisma.service.js';
import { REGISTRATION_VIEW_SELECT, toRegistrationView } from './public-registration-view.js';
import { RegistrationPaymentContextService } from './registration-payment-context.service.js';

@Injectable()
export class RegistrationQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentContext: RegistrationPaymentContextService,
  ) {}

  /** Requests the caller filed, plus those naming a player the caller owns (partner requests). */
  async list(userId: string): Promise<{ data: PublicRegistrationView[] }> {
    const [owned, payment] = await Promise.all([ownedPlayerIds(this.prisma, userId), this.paymentContext.load()]);
    const rows = await this.prisma.registration.findMany({
      where: { OR: [{ registrantId: userId }, { playerAId: { in: owned } }, { playerBId: { in: owned } }] },
      orderBy: { createdAt: 'desc' },
      take: PUBLIC_ACCOUNT_LIST_MAX,
      select: REGISTRATION_VIEW_SELECT,
    });
    const ownedSet = new Set(owned);
    return { data: rows.map((row) => toRegistrationView(row, userId, ownedSet, payment)) };
  }
}
