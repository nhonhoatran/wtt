import { buildPrismaClientOptions, PrismaClient } from '@kamito/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuditService } from '../src/common/audit/audit.service.js';
import { API_ENV } from '../src/common/config/app-config.module.js';
import type { ApiEnv } from '../src/common/config/env-schema.js';
import { CommittedWriteRunner } from '../src/common/write/committed-write-runner.js';
import { RankingEnqueueService } from '../src/modules/ranking-jobs/ranking-enqueue.service.js';
import { RevalidationEnqueueService } from '../src/modules/revalidation/revalidation-enqueue.service.js';
import { AutoScheduleService } from '../src/modules/scheduling/auto-schedule.service.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { MatchApi } from './support/match-flow-helpers.js';
import { SESSION_DATE } from './support/scheduling-fixtures.js';

describe('batched auto-schedule apply (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let adminId: string;
  let fx: Fixtures;
  let venueId: string;
  let sessionId: string;
  let drawId: string;
  let connectionString: string;
  let counting: PrismaClient;
  const queries: string[] = [];
  const url = () => `${API}/events/${fx.eventId}/auto-schedule`;
  const preview = () => kit.write('post', `${url()}/preview`, admin, { sessionIds: [sessionId] });
  const apply = (fingerprint: string) => kit.write('post', `${url()}/apply`, admin, { sessionIds: [sessionId], expectedFingerprint: fingerprint });
  const rows = () => kit.prisma.match.findMany({ where: { eventId: fx.eventId }, orderBy: { id: 'asc' } });
  const roundOne = () => kit.prisma.match.findMany({ where: { drawId, round: { number: 1 } }, orderBy: { orderInRound: 'asc' } });

  /** Every test starts from the freshly published draw (unscheduled, nothing played), even after an earlier failure. */
  beforeEach(async () => {
    const ids = (await rows()).map((m) => m.id);
    await kit.prisma.game.deleteMany({ where: { matchId: { in: ids } } });
    await kit.prisma.match.updateMany({
      where: { eventId: fx.eventId },
      data: { status: 'SCHEDULED', resultType: null, winnerSide: null, startedAt: null, officialAt: null, sessionId: null, tableId: null, orderInSession: null, scheduledAt: null },
    });
    await kit.prisma.auditLog.deleteMany({ where: { action: 'match.schedule', entityId: { in: ids } } });
  });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const adminUser = await kit.createUser({ role: 'ADMIN' });
    adminId = adminUser.id;
    admin = await kit.signIn(adminUser);
    connectionString = kit.app.get<ApiEnv>(API_ENV).DATABASE_URL;
    fx = await createEventFixtures(kit, admin, ['MS']);
    const venue = await kit.prisma.venue.create({
      data: { name: `Venue ${fx.tag}`, tables: { create: ['T1', 'T2', 'T3', 'T4'].map((code, order) => ({ code, order })) } },
      include: { tables: { orderBy: { order: 'asc' } } },
    });
    venueId = venue.id;
    await kit.prisma.event.update({ where: { id: fx.eventId }, data: { venueId } });
    await new DrawFixtureKit(kit, admin, fx).addEntries(fx.subEvents.MS!, 0, 32);
    const created = await kit.write('post', `${API}/sub-events/${fx.subEvents.MS}/draws`, admin, { kind: 'MAIN' }).expect(201);
    await kit.write('post', `${API}/draws/${created.body.data.id}/publish`, admin, { expectedVersion: created.body.data.version }).expect(200);
    drawId = created.body.data.id;
    const session = await kit
      .write('post', `${API}/events/${fx.eventId}/sessions`, admin, { code: 'BATCH', date: SESSION_DATE, startTime: '08:00', endTime: '18:00', venueId, tableIds: venue.tables.map((t) => t.id) })
      .expect(201);
    sessionId = session.body.data.id;
    counting = new PrismaClient({ ...buildPrismaClientOptions({ connectionString }), log: [{ emit: 'event', level: 'query' }] });
    (counting as unknown as { $on: (event: 'query', cb: (q: { query: string }) => void) => void }).$on('query', (q) => queries.push(q.query));
  }, 240_000);

  afterAll(async () => {
    if (!kit) return;
    await counting?.$disconnect();
    const matchIds = (await kit.prisma.match.findMany({ where: { eventId: fx?.eventId }, select: { id: true } })).map((m) => m.id);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: [...matchIds, ...(sessionId ? [sessionId] : [])] } } });
    await cleanupDraws(kit, Object.values(fx?.subEvents ?? {}), fx?.eventId);
    await cleanupFixtures(kit, fx);
    if (venueId) await kit.prisma.venue.deleteMany({ where: { id: venueId } });
    await kit.close();
  }, 60_000);

  it('applies every proposed assignment in a statement count independent of the assignments', async () => {
    const proposal = (await preview().expect(200)).body.data;
    expect(proposal.assignments.length).toBeGreaterThanOrEqual(16);
    const service = new AutoScheduleService(counting as never, new AuditService(counting as never), new CommittedWriteRunner(counting as never, kit.app.get(RevalidationEnqueueService), kit.app.get(RankingEnqueueService)));
    queries.length = 0;
    await service.apply(fx.eventId, { sessionIds: [sessionId], expectedFingerprint: proposal.fingerprint });
    const statements = queries.filter((q) => !/^\s*(BEGIN|COMMIT|SET TRANSACTION)/i.test(q));
    // Constant in the number of assignments: one batched UPDATE and one audit INSERT. The rest is the scope locks,
    // the snapshot load (Prisma relation fan-out, ~19 reads) and the post-commit tag context. HEAD issues 93 for 30 assignments.
    expect(statements.filter((q) => q.includes('UPDATE "Match" AS m'))).toHaveLength(1);
    expect(statements.filter((q) => /INSERT INTO "public"."AuditLog"/i.test(q))).toHaveLength(1);
    expect(statements.length).toBeLessThanOrEqual(40);
    expect(await kit.prisma.match.count({ where: { eventId: fx.eventId, sessionId } })).toBe(proposal.assignments.length);
  }, 60_000);

  it('does not wait on the row lock of an OFFICIAL match', async () => {
    const official = (await roundOne())[0]!;
    await kit.prisma.match.update({ where: { id: official.id }, data: { status: 'OFFICIAL', resultType: 'WALKOVER', winnerSide: 1, officialAt: new Date() } });
    const proposal = (await preview().expect(200)).body.data;
    expect(proposal.assignments.some((a: { matchId: string }) => a.matchId === official.id)).toBe(false);
    const holder = new PrismaClient(buildPrismaClientOptions({ connectionString }));
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const ready = new Promise<void>((resolve) => (locked = resolve));
    const tx = holder.$transaction(
      async (t) => {
        await t.$queryRaw`SELECT "id" FROM "Match" WHERE "id" = ${official.id} FOR UPDATE`;
        locked();
        await held;
      },
      { timeout: 30_000 },
    );
    try {
      await ready;
      const started = Date.now();
      await apply(proposal.fingerprint).expect(200);
      expect(Date.now() - started).toBeLessThan(3000);
    } finally {
      release();
      await tx;
      await holder.$disconnect();
    }
  }, 60_000);

  it('writes the expected row effects and one audit row per assignment', async () => {
    const before = await rows();
    const proposal = (await preview().expect(200)).body.data;
    await apply(proposal.fingerprint).expect(200);
    const after = await rows();
    let assigned = 0;
    for (const old of before) {
      const current = after.find((m) => m.id === old.id)!;
      const a = proposal.assignments.find((x: { matchId: string }) => x.matchId === old.id);
      if (!a) {
        expect(current).toEqual(old);
        continue;
      }
      assigned += 1;
      expect(current).toMatchObject({ sessionId: a.sessionId, tableId: a.tableId, orderInSession: a.orderInSession, scheduleVersion: old.scheduleVersion + 1, version: old.version, status: old.status });
      expect(current.scheduledAt?.toISOString()).toBe(a.scheduledAt);
      expect(current.updatedAt.getTime()).toBeGreaterThan(old.updatedAt.getTime());
      expect(Math.abs(Date.now() - current.updatedAt.getTime())).toBeLessThan(120_000);
      const audits = await kit.prisma.auditLog.findMany({ where: { entityId: old.id, action: 'match.schedule' } });
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({ actorType: 'USER', actorId: adminId, entity: 'Match', before: { sessionId: null } });
      expect(audits[0]!.requestId).toBeTruthy();
      expect(audits[0]!.after).toMatchObject({ matchId: old.id, automatic: true, sessionId: a.sessionId, orderInSession: a.orderInSession });
    }
    expect(assigned).toBe(proposal.assignments.length);
    expect(assigned).toBeGreaterThan(0);
  }, 60_000);

  it('answers STALE and writes nothing when a candidate is scheduled between preview and apply', async () => {
    const proposal = (await preview().expect(200)).body.data;
    const target = proposal.assignments[0];
    await kit.prisma.match.update({ where: { id: target.matchId }, data: { sessionId, tableId: target.tableId, orderInSession: 99, scheduledAt: new Date(target.scheduledAt) } });
    const before = await rows();
    const stale = await apply(proposal.fingerprint).expect(409);
    expect(stale.body.error.code).toBe('AUTO_SCHEDULE_STALE');
    expect(await rows()).toEqual(before);
    expect(await kit.prisma.auditLog.count({ where: { action: 'match.schedule', entityId: { in: before.map((m) => m.id) } } })).toBe(0);
  }, 60_000);

  it('stays valid when progress is saved on a live match between preview and apply', async () => {
    const api = new MatchApi(kit, admin);
    const live = (await roundOne())[0]!;
    const startRes = await api.post(`/matches/${live.id}/start`, { expectedVersion: live.version });
    if (startRes.status !== 200) throw new Error(JSON.stringify(startRes.body));
    const started = startRes.body.data;
    const proposal = (await preview().expect(200)).body.data;
    await api.post(`/matches/${live.id}/save-progress`, { expectedVersion: started.version, games: [{ score1: 11, score2: 7 }] }).expect(200);
    const applied = await apply(proposal.fingerprint);
    expect(applied.status).toBe(200);
    expect(applied.body.data.assignments).toEqual(proposal.assignments);
  }, 60_000);
});
