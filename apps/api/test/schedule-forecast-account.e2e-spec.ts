import { PUBLIC_ACCOUNT_ROUTES, todayInTimezone, type PublicAccountMatches } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupAccountLinks, createClaim } from './support/online-registration-fixtures.js';
import { cleanupPublicWorld, setupPublicWorld, type PublicWorld } from './support/public-api-kit.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';

const MIN = 60_000;
const KEY = 'schedule.liveForecast';

describe('live forecast on the signed-in "my matches" list (real Postgres)', () => {
  let kit: PublicAccountKit;
  let world: PublicWorld;
  let visitor: Visitor;
  let match: { id: string; matchNo: number };
  let before: string;
  let venueId: string;
  const read = async () => (await kit.get(PUBLIC_ACCOUNT_ROUTES.matches, visitor.cookie).expect(200)).body.data as PublicAccountMatches;

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    world = await setupPublicWorld(kit.admin, await kit.adminCookie());
    visitor = await kit.visitor('fc-a');
    const row = await kit.prisma.match.findFirstOrThrow({
      where: { drawId: world.wsDrawId, status: 'SCHEDULED', resultType: null, side1EntryId: { not: null }, side2EntryId: { not: null } },
      select: { id: true, matchNo: true, side1Entry: { select: { competitor: { select: { playerId: true } } } } },
    });
    match = row;
    await createClaim(kit.prisma, { publicUserId: visitor.id, playerId: row.side1Entry!.competitor.playerId!, status: 'APPROVED' });
    const event = await kit.prisma.event.findUniqueOrThrow({ where: { id: world.fx.eventId }, select: { timezone: true } });
    const venue = await kit.prisma.venue.create({ data: { name: `Forecast ${world.tag}`, tables: { create: [{ code: 'FT1' }] } }, include: { tables: true } });
    venueId = venue.id;
    const session = await kit.prisma.eventSession.create({
      data: { eventId: world.fx.eventId, venueId, code: 'FC', date: new Date(`${todayInTimezone(event.timezone, new Date())}T00:00:00Z`), startTime: new Date(Date.now() - 120 * MIN), tables: { create: [{ tableId: venue.tables[0]!.id, order: 0 }] } },
    });
    // A match ahead of it on the table started 40 minutes ago (10 planned) and is still LIVE; this one was published 20 minutes ago: its forecast is now.
    const ahead = await kit.prisma.match.findFirstOrThrow({ where: { drawId: world.wsDrawId, status: 'SCHEDULED', id: { not: row.id } }, select: { id: true } });
    before = ahead.id;
    const slot = { sessionId: session.id, tableId: venue.tables[0]!.id };
    await kit.prisma.match.update({ where: { id: ahead.id }, data: { ...slot, orderInSession: 1, status: 'LIVE', startedAt: new Date(Date.now() - 40 * MIN), scheduledAt: new Date(Date.now() - 40 * MIN), estimatedMinutesOverride: 10 } });
    await kit.prisma.match.update({ where: { id: row.id }, data: { ...slot, orderInSession: 2, scheduledAt: new Date(Date.now() - 20 * MIN) } });
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      await kit.prisma.appSetting.deleteMany({ where: { key: KEY } });
      await cleanupAccountLinks(kit.prisma, { publicUserIds: [visitor.id] });
      await kit.prisma.match.updateMany({ where: { id: { in: [match.id, before] } }, data: { sessionId: null, tableId: null, orderInSession: null } });
      await kit.prisma.eventSession.deleteMany({ where: { eventId: world.fx.eventId } });
      await kit.prisma.venue.deleteMany({ where: { id: venueId } });
      await cleanupPublicWorld(kit.admin, world);
    } finally {
      await kit.close();
    }
  }, 60_000);

  it('setting off: no forecast key; on: the expected start, scheduledAt unchanged', async () => {
    const off = await read();
    expect(JSON.stringify(off)).not.toContain('"forecast"');
    await kit.prisma.appSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: true }, update: { value: true } });
    const t0 = Date.now();
    const on = await read();
    const item = on.items.find((i) => i.matchNo === match.matchNo)!;
    expect(item.forecast?.early).toBe(false);
    expect(Date.parse(item.forecast!.at)).toBeGreaterThanOrEqual(t0 - 1000);
    expect(item.scheduledAt).toBe(off.items.find((i) => i.matchNo === match.matchNo)!.scheduledAt);
  });
});
