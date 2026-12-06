import type { BracketPosition } from '@kamito/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { BestPlacedKit, ladder } from './support/best-placed-kit.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { createScoringRule } from './support/group-test-helpers.js';

const refKey = (p: BracketPosition) => JSON.stringify(p.sourceRef);

describe('knockout seed pins, unit separation and bye balance (real Postgres)', () => {
  let kit: AuthTestKit;
  let adminCookie: string;
  let fx: Fixtures;
  let players: DrawFixtureKit;
  let ruleId: string;
  let groupKit: BestPlacedKit;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    fx = await createEventFixtures(kit, adminCookie, ['MS', 'WS', 'MD', 'WD', 'XD']);
    players = new DrawFixtureKit(kit, adminCookie, fx);
    ruleId = (await createScoringRule(kit, fx.tag, null)).id;
    groupKit = new BestPlacedKit(kit, adminCookie, fx, players, ruleId);
  }, 240_000);

  afterAll(async () => {
    if (kit) {
      await cleanupDraws(kit, Object.values(fx?.subEvents ?? {}), fx?.eventId);
      await cleanupFixtures(kit, fx);
      await kit.prisma.groupScoringRule.deleteMany({ where: { id: ruleId } });
      await kit.close();
    }
  }, 60_000);

  it('switch off: place-group-qualifiers fills every placeholder where it stands and audits no unit exchanges', async () => {
    const { mainId, groups } = await groupKit.setup('XD', { entries: 16, groupCount: 4, advance: 2, best: 0 });
    const before = await groupKit.positions(mainId);
    for (const group of groups) await groupKit.playGroup(group, ladder(false));
    const placed = await groupKit.place(mainId);
    expect(placed.status, JSON.stringify(placed.body)).toBe(200);

    const after = await groupKit.positions(mainId);
    expect(after.map(refKey)).toEqual(before.map(refKey));
    const audit = await groupKit.placementAudit(mainId);
    const record = audit.after as { places: Record<string, string>; unitExchanges?: unknown };
    expect(record).not.toHaveProperty('unitExchanges');
    for (const slot of after.filter((p) => p.sourceRef)) {
      const ref = slot.sourceRef as { group: string; place: number };
      expect(slot.entryId).toBe(record.places[`${ref.group}:${ref.place}`]);
    }
  }, 180_000);
});
