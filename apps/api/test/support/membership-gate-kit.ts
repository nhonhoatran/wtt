import { membershipSettings, membershipYearOf } from '@kamito/shared';
import type { PrismaClient } from '@kamito/db';

/** Switch + membership rows for the entry-gate specs. `reset()` removes what the spec wrote (Membership RESTRICTs its player). */
export class MembershipGateKit {
  private readonly playerIds = new Set<string>();

  constructor(private readonly prisma: PrismaClient, private readonly eventId: string) {}

  async setSwitch(on: boolean): Promise<void> {
    const key = membershipSettings.membershipRequiredForEntry.key;
    await this.prisma.appSetting.upsert({ where: { key }, create: { key, value: on }, update: { value: on } });
  }

  async year(): Promise<number> {
    return membershipYearOf((await this.prisma.event.findUniqueOrThrow({ where: { id: this.eventId }, select: { startDate: true } })).startDate);
  }

  async give(playerId: string, status: 'PENDING' | 'PAID' | 'WAIVED', year?: number): Promise<void> {
    this.playerIds.add(playerId);
    const row = { status, year: year ?? (await this.year()), amountVnd: 0, ...(status !== 'PENDING' && { confirmedById: 'gate-spec' }), ...(status === 'PAID' && { paidAt: new Date() }), ...(status === 'WAIVED' && { note: 'Đội tuyển' }) };
    await this.prisma.membership.create({ data: { playerId, ...row } });
  }

  async reset(): Promise<void> {
    await this.prisma.membership.deleteMany({ where: { playerId: { in: [...this.playerIds] } } });
    await this.prisma.appSetting.deleteMany({ where: { key: membershipSettings.membershipRequiredForEntry.key } });
  }
}
