import { membershipSettings } from '@kamito/shared';
import type { PrismaClient } from '@kamito/db';
import { cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './entries-fixtures.js';
import type { AuthTestKit } from './auth-test-kit.js';

/** Players for membership specs (names carry the fixture tag so list searches find only these) and the clean-up that Membership's RESTRICT key needs. */
export class MembershipWorld {
  private readonly settingKeys: string[] = [];

  private constructor(readonly kit: AuthTestKit, readonly adminCookie: string, readonly fx: Fixtures) {}

  static async start(kit: AuthTestKit, adminCookie: string): Promise<MembershipWorld> {
    return new MembershipWorld(kit, adminCookie, await createEventFixtures(kit, adminCookie, ['MS']));
  }

  get prisma(): PrismaClient {
    return this.kit.prisma;
  }

  player = (label: string) => createPlayer(this.kit, this.adminCookie, this.fx, { fullName: `Hoi vien ${label} ${this.fx.tag}`, gender: 'MALE' });

  /** Stores an AppSetting row for this spec; `close()` deletes it. */
  async setSetting(key: string, value: unknown): Promise<void> {
    await this.prisma.appSetting.upsert({ where: { key }, create: { key, value: value as never }, update: { value: value as never } });
    if (!this.settingKeys.includes(key)) this.settingKeys.push(key);
  }

  setFee = (feeVnd: number) => this.setSetting(membershipSettings.membershipFeeVnd.key, feeVnd);

  async close(): Promise<void> {
    const rows = await this.prisma.membership.findMany({ where: { playerId: { in: this.fx.playerIds } }, select: { id: true } });
    await this.prisma.auditLog.deleteMany({ where: { entityId: { in: rows.map((row) => row.id) } } });
    await this.prisma.membership.deleteMany({ where: { playerId: { in: this.fx.playerIds } } });
    await this.prisma.appSetting.deleteMany({ where: { key: { in: this.settingKeys } } });
    await cleanupFixtures(this.kit, this.fx);
  }
}
