import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import { candidateMatchIds, writeAssignments } from '../src/modules/scheduling/auto-schedule-apply.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { SESSION_DATE } from './support/scheduling-fixtures.js';

type Tx = Prisma.TransactionClient;

describe('auto-schedule apply vs concurrent writers (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let fx: Fixtures;
  let venueId: string;
  let sessionId: string;
  let tableIds: string[];
  const url = () => `${API}/events/${fx.eventId}/auto-schedule`;
  const preview = () => kit.write('post', `${url()}/preview`, admin, { sessionIds: [sessionId] });
  const apply = (fingerprint: string) => kit.write('post', `${url()}/apply`, admin, { sessionIds: [sessionId], expectedFingerprint: fingerprint });
  const rows = () => kit.prisma.match.findMany({ where: { eventId: fx.eventId }, orderBy: { id: 'asc' } });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    fx = await createEventFixtures(kit, admin, ['MS']);
    const venue = await kit.prisma.venue.create({
      data: { name: `Venue ${fx.tag}`, tables: { create: ['T1', 'T2', 'T3', 'T4'].map((code, order) => ({ code, order })) } },
      include: { tables: { orderBy: { order: 'asc' } } },
    });
    venueId = venue.id;
    tableIds = venue.tables.map((t) => t.id);
    await kit.prisma.event.update({ where: { id: fx.eventId }, data: { venueId } });
    await new DrawFixtureKit(kit, admin, fx).addEntries(fx.subEvents.MS!, 0, 32);
    const created = await kit.write('post', `${API}/sub-events/${fx.subEvents.MS}/draws`, admin, { kind: 'MAIN' }).expect(201);
    await kit.write('post', `${API}/draws/${created.body.data.id}/publish`, admin, { expectedVersion: created.body.data.version }).expect(200);
    const session = await kit
      .write('post', `${API}/events/${fx.eventId}/sessions`, admin, { code: 'RACE', date: SESSION_DATE, startTime: '08:00', endTime: '18:00', venueId, tableIds })
      .expect(201);
    sessionId = session.body.data.id;
  }, 240_000);

  beforeEach(async () => {
    const ids = (await rows()).map((m) => m.id);
    await kit.prisma.match.updateMany({
      where: { eventId: fx.eventId },
      data: { status: 'SCHEDULED', resultType: null, winnerSide: null, startedAt: null, officialAt: null, sessionId: null, tableId: null, orderInSession: null, scheduledAt: null },
    });
    await kit.prisma.auditLog.deleteMany({ where: { action: 'match.schedule', entityId: { in: ids } } });
  });

  afterAll(async () => {
    if (!kit) return;
    const matchIds = (await kit.prisma.match.findMany({ where: { eventId: fx?.eventId }, select: { id: true } })).map((m) => m.id);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: [...matchIds, ...(sessionId ? [sessionId] : [])] } } });
    await cleanupDraws(kit, Object.values(fx?.subEvents ?? {}), fx?.eventId);
    await cleanupFixtures(kit, fx);
    if (venueId) await kit.prisma.venue.deleteMany({ where: { id: venueId } });
    await kit.close();
  }, 60_000);

  /**
   * A writer takes the SubEvent lock first (like every schedule/result writer); the apply starts and blocks on it;
   * the writer then changes rows and commits. The apply must not plan from anything older than that commit.
   */
  async function raceDuringLockWait(change: (tx: Tx, reserved: { id: string; scheduledAt: Date }) => Promise<unknown>) {
    const reserved = await kit.prisma.match.findFirstOrThrow({ where: { eventId: fx.eventId, round: { number: 1 } }, orderBy: { matchNo: 'asc' } });
    const at = new Date(`${SESSION_DATE}T01:00:00.000Z`);
    await kit.prisma.match.update({ where: { id: reserved.id }, data: { sessionId, tableId: tableIds[0], orderInSession: 1, scheduledAt: at } });
    const proposal = (await preview().expect(200)).body.data;
    let release!: () => void;
    const go = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const ready = new Promise<void>((resolve) => (locked = resolve));
    const writer = kit.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "SubEvent" WHERE "id" = ${fx.subEvents.MS!} FOR UPDATE`;
        locked();
        await go;
        await change(tx, { id: reserved.id, scheduledAt: at });
      },
      { timeout: 30_000 },
    );
    await ready;
    const pending = apply(proposal.fingerprint).then((r) => r); // supertest only sends once then() is called
    let waiting = 0;
    for (let i = 0; i < 100 && waiting === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const found = await kit.prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%SubEvent%FOR UPDATE%'`;
      waiting = Number(found[0]!.n);
    }
    expect(waiting).toBeGreaterThan(0);
    release();
    await writer;
    return { response: await pending, reservedId: reserved.id, before: await rows() };
  }

  const expectStaleAndNothingWritten = async (race: Awaited<ReturnType<typeof raceDuringLockWait>>) => {
    expect(race.response.status).toBe(409);
    expect(race.response.body.error.code).toBe('AUTO_SCHEDULE_STALE');
    expect(await rows()).toEqual(race.before);
    expect(await kit.prisma.auditLog.count({ where: { action: 'match.schedule', entityId: { in: race.before.map((m) => m.id) } } })).toBe(0);
  };

  it('answers STALE when a target-session match is moved while the apply waits for its locks', async () => {
    const race = await raceDuringLockWait((tx, m) =>
      tx.$executeRaw`UPDATE "Match" SET "tableId" = ${tableIds[1]!}, "orderInSession" = 1, "scheduleVersion" = "scheduleVersion" + 1 WHERE "id" = ${m.id}`,
    );
    await expectStaleAndNothingWritten(race);
  }, 120_000);

  it('answers STALE when a target-session match is started while the apply waits for its locks', async () => {
    const race = await raceDuringLockWait((tx, m) =>
      tx.$executeRaw`UPDATE "Match" SET "status" = 'LIVE', "startedAt" = ${new Date(m.scheduledAt.getTime() + 45 * 60_000)} WHERE "id" = ${m.id}`,
    );
    await expectStaleAndNothingWritten(race);
  }, 120_000);

  it('answers STALE when a candidate is scheduled while the apply waits for its locks', async () => {
    const race = await raceDuringLockWait(async (tx, m) => {
      const [c] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Match" WHERE "eventId" = ${fx.eventId} AND "sessionId" IS NULL AND "id" <> ${m.id} ORDER BY "matchNo" LIMIT 1`;
      await tx.$executeRaw`UPDATE "Match" SET "sessionId" = ${sessionId}, "tableId" = ${tableIds[3]!}, "orderInSession" = 50, "scheduleVersion" = "scheduleVersion" + 1 WHERE "id" = ${c!.id}`;
    });
    await expectStaleAndNothingWritten(race);
  }, 120_000);

  it('the batched UPDATE guard rejects a row that is no longer an unscheduled SCHEDULED match', async () => {
    const [free, taken] = await kit.prisma.match.findMany({ where: { eventId: fx.eventId, round: { number: 1 } }, orderBy: { matchNo: 'asc' }, take: 2 });
    await kit.prisma.match.update({ where: { id: taken!.id }, data: { sessionId, tableId: tableIds[0], orderInSession: 1, scheduledAt: new Date(`${SESSION_DATE}T01:00:00.000Z`) } });
    const before = await rows();
    const assignment = (id: string, order: number) => ({ matchId: id, matchNo: 0, sessionId, sessionCode: 'RACE', tableId: tableIds[1]!, tableCode: 'T2', orderInSession: order, scheduledAt: `${SESSION_DATE}T02:00:00.000Z` });
    await expect(
      kit.prisma.$transaction(async (tx) => {
        expect(await candidateMatchIds(tx, fx.eventId)).toContain(free!.id);
        await writeAssignments(tx, [assignment(free!.id, 1), assignment(taken!.id, 2)]);
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(await rows()).toEqual(before);
  }, 60_000);
});
