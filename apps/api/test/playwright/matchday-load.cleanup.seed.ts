import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AuthTestKit } from '../support/auth-test-kit.js';
import { cleanupDraws } from '../support/draw-play-helpers.js';
import { cleanupFixtures } from '../support/entries-fixtures.js';
import { assertPublishingTestTarget } from '../support/publishing-test-safety.js';
import type { MatchdayLoadWorld } from './matchday-load.seed.js';

const target = process.env.E2E_LOAD_WORLD_FILE;
let kit: AuthTestKit;

beforeAll(async () => {
  assertPublishingTestTarget(process.env);
  kit = await AuthTestKit.start();
}, 60_000);

afterAll(async () => {
  await kit?.close();
});

it('removes the seeded match day, the rate-limit override, the admin user and the world file', async () => {
  if (!target) throw new Error('E2E_LOAD_WORLD_FILE is required');
  if (!existsSync(target)) return;
  // The seed writes this file after every stage, so it may be partial when the seed failed.
  const world = JSON.parse(await readFile(target, 'utf8')) as Partial<MatchdayLoadWorld>;
  const { prisma } = kit;
  if (!world.userId) throw new Error('world file has no userId; nothing to clean');
  if (world.fx?.eventId) {
    const matchIds = (await prisma.match.findMany({ where: { eventId: world.fx.eventId }, select: { id: true } })).map((m) => m.id);
    const sessionIds = (await prisma.eventSession.findMany({ where: { eventId: world.fx.eventId }, select: { id: true } })).map((s) => s.id);
    await prisma.auditLog.deleteMany({ where: { entityId: { in: [...matchIds, ...sessionIds] } } });
    await cleanupDraws(kit, Object.values(world.fx.subEvents), world.fx.eventId);
    await cleanupFixtures(kit, world.fx);
  }
  if (world.venueId) await prisma.venue.deleteMany({ where: { id: world.venueId } });
  if (world.rateLimitOverridden) {
    const key = 'public.rateLimit.maxRequests';
    if (world.previousRateLimit) await prisma.appSetting.update({ where: { key }, data: { value: world.previousRateLimit.value as never } });
    else await prisma.appSetting.deleteMany({ where: { key } });
  }
  // An event whose fixture creation failed half-way is not in the file; find it through the audit trail of the seed user.
  const stray = await prisma.auditLog.findMany({ where: { actorId: world.userId, action: 'event.create', entity: 'Event' }, select: { entityId: true } });
  const strayIds = stray.map((row) => row.entityId).filter((id) => id !== world.fx?.eventId);
  if (strayIds.length) {
    await prisma.event.deleteMany({ where: { id: { in: strayIds } } });
    await prisma.auditLog.deleteMany({ where: { entityId: { in: strayIds } } });
  }
  await prisma.auditLog.deleteMany({ where: { OR: [{ entityId: world.userId }, { actorId: world.userId }] } });
  await prisma.user.deleteMany({ where: { id: world.userId } });
  if (world.fx?.eventId) expect(await prisma.event.count({ where: { id: world.fx.eventId } })).toBe(0);
  await rm(target);
}, 180_000);
