import { Injectable } from '@nestjs/common';
import { lockApprovedClaimsForShare, lockPlayersForShare, ownedPlayerIds } from '@kamito/db';
import { currentMembershipYear, membershipSettings, paymentSettings, tournamentSettings, type PublicMembershipView } from '@kamito/shared';
import { AuditService } from '../../../common/audit/audit.service.js';
import { isUniqueViolation } from '../../../common/crud/delete-guard.js';
import { allocateMembershipCode } from '../../memberships/membership-code.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AppSettingsService } from '../../settings/app-settings.service.js';
import { toPlayerBrief, PLAYER_BRIEF_SELECT } from '../common/public-player-brief.js';
import { visitorError } from '../common/visitor-errors.js';
import { RegistrationPaymentContextService } from '../registrations/registration-payment-context.service.js';
import { buildMembershipView } from './membership-view.js';

@Injectable()
export class AccountMembershipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: AppSettingsService,
    private readonly paymentContext: RegistrationPaymentContextService,
  ) {}

  private async inputs() {
    const [fee, zone, payment] = await Promise.all([
      this.settings.get(membershipSettings.membershipFeeVnd),
      this.settings.get(tournamentSettings.defaultTimezone),
      this.paymentContext.load(),
    ]);
    return { fee, year: currentMembershipYear(new Date(), zone), bank: payment.bank };
  }

  /** The caller's owned players for the current year. With no fee set, only players that already hold a row show (nothing to pay or ask). */
  async list(userId: string): Promise<{ data: PublicMembershipView[] }> {
    const { fee, year, bank } = await this.inputs();
    const owned = await ownedPlayerIds(this.prisma, userId);
    const players = await this.prisma.player.findMany({
      where: { id: { in: owned }, mergedIntoId: null, isActive: true },
      select: { ...PLAYER_BRIEF_SELECT, memberships: { where: { year }, select: { status: true, amountVnd: true, paidAt: true, paymentCode: true } } },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    });
    const views = players.flatMap((player) => {
      const row = player.memberships[0] ?? null;
      return row || fee > 0 ? [buildMembershipView(toPlayerBrief(player), year, row, fee, bank)] : [];
    });
    return { data: views };
  }

  /**
   * Issues the memo code once per (player, year); a repeat returns the same code without an audit row.
   * Lock order: Player (share), the caller's approved claims, then the row. A concurrent first request from a second owner of the same
   * player loses on the unique key, and one retry re-reads the winner's row.
   */
  async requestCode(userId: string, playerId: string): Promise<{ data: PublicMembershipView }> {
    const inputs = await this.inputs();
    const prefix = await this.settings.get(paymentSettings.paymentMemoPrefix);
    try {
      return await this.issue(userId, playerId, inputs, prefix);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return this.issue(userId, playerId, inputs, prefix);
    }
  }

  private issue(userId: string, playerId: string, { fee, year, bank }: Awaited<ReturnType<AccountMembershipsService['inputs']>>, prefix: string) {
    return this.prisma.$transaction(async (tx) => {
      const [locked] = await lockPlayersForShare(tx, [playerId]);
      await lockApprovedClaimsForShare(tx, userId);
      // Someone else's player and a merged or inactive one look the same: not found.
      if (!locked || locked.mergedIntoId || !locked.isActive || !(await ownedPlayerIds(tx, userId)).includes(playerId)) throw visitorError('PLAYER_NOT_FOUND');
      const player = await tx.player.findUniqueOrThrow({ where: { id: playerId }, select: PLAYER_BRIEF_SELECT });
      const existing = await tx.membership.findUnique({ where: { playerId_year: { playerId, year } } });
      if (existing && existing.status !== 'PENDING') throw visitorError('PAYMENT_NOT_REQUIRED');
      if (existing?.paymentCode) return { data: buildMembershipView(toPlayerBrief(player), year, existing, fee, bank) };
      if (fee === 0) throw visitorError('PAYMENT_NOT_REQUIRED');
      if (!bank) throw visitorError('PAYMENT_UNAVAILABLE');
      const data = { paymentCode: await allocateMembershipCode(tx, prefix), amountVnd: fee };
      const row = existing
        ? await tx.membership.update({ where: { id: existing.id }, data })
        : await tx.membership.create({ data: { playerId, year, status: 'PENDING', ...data } });
      await this.audit.record(
        { action: 'membership.code.create', entity: 'Membership', entityId: row.id, after: { playerId, year, amountVnd: fee }, actorPublicUserId: userId },
        tx,
      );
      return { data: buildMembershipView(toPlayerBrief(player), year, row, fee, bank) };
    });
  }
}
