import { buildPrismaClientOptions, PrismaClient } from '@kamito/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API_ENV } from '../src/common/config/app-config.module.js';
import type { ApiEnv } from '../src/common/config/env-schema.js';
import { loadAutoSchedule } from '../src/modules/scheduling/auto-schedule-data.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { SESSION_DATE } from './support/scheduling-fixtures.js';

interface World {
  fx: Fixtures;
  sessionId: string;
  venueId: string;
  entries: number;
}

/**
 * Statement count of the auto-schedule snapshot loader (`loadAutoSchedule`: the preview and the apply both start with it).
 * Measured baseline (P36c, Prisma relation select, READ COMMITTED): 4 entries (3 matches) and 32 entries (31 matches) both
 * issue 24 statements each (Prisma relation fan-out is per query shape). The bound below is deliberately loose (not tuned to the tiny fixture).
 */
describe('auto-schedule snapshot loader statement count (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let connectionString: string;
  let counting: PrismaClient;
  const queries: string[] = [];
  const worlds: World[] = [];

  async function buildWorld(entries: number): Promise<World> {
    const fx = await createEventFixtures(kit, admin, ['MS']);
    const venue = await kit.prisma.venue.create({
      data: { name: `Venue ${fx.tag}`, tables: { create: ['T1', 'T2', 'T3', 'T4'].map((code, order) => ({ code, order })) } },
      include: { tables: { orderBy: { order: 'asc' } } },
    });
    await kit.prisma.event.update({ where: { id: fx.eventId }, data: { venueId: venue.id } });
    await new DrawFixtureKit(kit, admin, fx).addEntries(fx.subEvents.MS!, 0, entries);
    const created = await kit.write('post', `${API}/sub-events/${fx.subEvents.MS}/draws`, admin, { kind: 'MAIN' }).expect(201);
    await kit.write('post', `${API}/draws/${created.body.data.id}/publish`, admin, { expectedVersion: created.body.data.version }).expect(200);
    const session = await kit
      .write('post', `${API}/events/${fx.eventId}/sessions`, admin, { code: 'CNT', date: SESSION_DATE, startTime: '08:00', endTime: '18:00', venueId: venue.id, tableIds: venue.tables.map((t) => t.id) })
      .expect(201);
    const world = { fx, sessionId: session.body.data.id as string, venueId: venue.id, entries };
    worlds.push(world);
    return world;
  }

  /** Statements of one loader call, transaction control excluded. */
  async function loaderStatements(world: World): Promise<number> {
    queries.length = 0;
    const loaded = await loadAutoSchedule(counting, world.fx.eventId, [world.sessionId]);
    expect(loaded.matches.length).toBe(world.entries - 1);
    return queries.filter((q) => !/^\s*(BEGIN|COMMIT|SET TRANSACTION)/i.test(q)).length;
  }

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    connectionString = kit.app.get<ApiEnv>(API_ENV).DATABASE_URL;
    counting = new PrismaClient({ ...buildPrismaClientOptions({ connectionString }), log: [{ emit: 'event', level: 'query' }] });
    (counting as unknown as { $on: (event: 'query', cb: (q: { query: string }) => void) => void }).$on('query', (q) => queries.push(q.query));
  }, 60_000);

  afterAll(async () => {
    await counting?.$disconnect();
    if (!kit) return;
    for (const world of worlds) {
      const matchIds = (await kit.prisma.match.findMany({ where: { eventId: world.fx.eventId }, select: { id: true } })).map((m) => m.id);
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: [...matchIds, world.sessionId] } } });
      await cleanupDraws(kit, Object.values(world.fx.subEvents), world.fx.eventId);
      await cleanupFixtures(kit, world.fx);
      await kit.prisma.venue.deleteMany({ where: { id: world.venueId } });
    }
    await kit.close();
  }, 120_000);

  it('does not grow with the number of matches and stays under a conservative bound', async () => {
    const small = await loaderStatements(await buildWorld(4));
    const large = await loaderStatements(await buildWorld(32));
    console.info(`auto-schedule loader statements: small(3 matches)=${small} large(31 matches)=${large}`);
    expect(small).toBeGreaterThan(0);
    // Relation fan-out is per query shape, not per match: ten times the matches adds no statements (slack of 2 for team-roster / lazy branches).
    expect(large).toBeLessThanOrEqual(small + 2);
    // Absolute guard, far above the measured count, so only a per-match (N+1) regression trips it.
    expect(large).toBeLessThanOrEqual(30);
  }, 240_000);
});
