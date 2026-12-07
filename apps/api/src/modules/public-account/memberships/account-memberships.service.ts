import { Injectable } from '@nestjs/common';
import { lockApprovedClaimsForShare, lockPlayersForShare, ownedPlayerIds } from '@kamito/db';
import { currentMembershipYear, membershipSettings, membershipYearOf, paymentSettings, tournamentSettings, type PublicMembershipView } from '@kamito/shared';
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
    const [[fee, zone, prefix], payment] = await Promise.all([
      this.settings.getMany([membershipSettings.membershipFeeVnd, tournamentSettings.defaultTimezone, paymentSettings.paymentMemoPrefix]),
      this.paymentContext.load(),
    ]);
    const now = new Date();
    const year = currentMembershipYear(now, zone);
    return { fee, prefix, year, years: await this.yearsOf(year, now), bank: payment.bank };
  }

  /**
   * The current year plus the start years of published events whose registration is open now (the gate asks for the start year),
   * so a visitor in December can pay for the year of a January event. Sorted, no duplicates.
   */
  private async yearsOf(current: number, now: Date): Promise<number[]> {
    const events = await this.prisma.event.findMany({
      where: { publishStatus: 'PUBLISHED', isCancelled: false, registrationOpensAt: { lte: now }, registrationClosesAt: { gt: now } },
      select: { startDate: true },
    });
    return [...new Set([current, ...events.map((event) => membershipYearOf(event.startDate))])].sort((a, b) => a - b);
  }

  /** The caller's owned players for the current year and the years of events open for registration (see yearsOf). With no fee set, only players that already hold a row show (nothing to pay or ask). */
  async list(userId: string): Promise<{ data: PublicMembershipView[] }> {
    const { fee, year: current, years, bank } = await this.inputs();
    const owned = await ownedPlayerIds(this.prisma, userId);
    const players = await this.prisma.player.findMany({
      where: { id: { in: owned }, mergedIntoId: null, isActive: true },
      select: { ...PLAYER_BRIEF_SELECT, memberships: { where: { year: { gte: current } }, select: { year: true, status: true, amountVnd: true, paidAt: true, paymentCode: true } } },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    });
    // Open-window years may show an empty card (to ask for a code); any other year >= current shows only an existing row,
    // so an issued code or a paid card never disappears when the window closes. Only listed years can ask for NEW codes.
    const shown = [...new Set([...years, ...players.flatMap((player) => player.memberships.map((membership) => membership.year))])].filter((year) => year >= current).sort((a, b) => a - b);
    const views = shown.flatMap((year) =>
      players.flatMap((player) => {
        const row = player.memberships.find((membership) => membership.year === year) ?? null;
        const view = buildMembershipView(toPlayerBrief(player), year, row, fee, bank);
        if (years.includes(year)) return row || fee > 0 ? [view] : [];
        return view.status === 'NONE' ? [] : [{ ...view, canRequestCode: false }];
      }),
    );
    return { data: views };
  }

  /**
   * Issues the memo code once per (player, year); a repeat returns the same code without an audit row.
   * Lock order: Player (share), the caller's approved claims, then the row. A concurrent first request from a second owner of the same
   * player loses on the unique key, and one retry re-reads the winner's row.
   */
  async requestCode(userId: string, playerId: string, requestedYear?: number): Promise<{ data: PublicMembershipView }> {
    const { years, ...base } = await this.inputs();
    const year = requestedYear ?? base.year;
    if (!years.includes(year)) throw visitorError('VALIDATION_FAILED', { fields: { year: 'invalid' } });
    const inputs = { ...base, year };
    try {
      return await this.issue(userId, playerId, inputs);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return this.issue(userId, playerId, inputs);
    }
  }

  private issue(userId: string, playerId: string, { fee, year, bank, prefix }: { fee: number; year: number; bank: Awaited<ReturnType<AccountMembershipsService['inputs']>>['bank']; prefix: string }) {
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
