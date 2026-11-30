import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CommittedWriteRunner } from '../src/common/write/committed-write-runner.js';
import { MatchQueryService } from '../src/modules/matches/match-query.service.js';
import { RANKING_RECOMPUTE_DELAYED, RankingEnqueueService } from '../src/modules/ranking-jobs/ranking-enqueue.service.js';
import { PUBLIC_REFRESH_DELAYED, RevalidationEnqueueService } from '../src/modules/revalidation/revalidation-enqueue.service.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { openRevalidateQueue, removeOwn, tagsSince } from './support/revalidate-queue-probe.js';

describe('committed write runner (real Postgres + Redis)', () => {
  let kit: AuthTestKit;
  let runner: CommittedWriteRunner;
  let admin: string;
  let operator: string;
  let fx: Fixtures;
  let drawId: string;
  const token = randomUUID().slice(0, 8).toLowerCase();
  const startedAt = Date.now();
  const queue = openRevalidateQueue();
  const tierIds: string[] = [];
  const listIds: string[] = [];
  const pause = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
  const makeTier = async (label: string) => {
    const tier = await kit.prisma.tier.create({ data: { code: `T${token}${label}`.toUpperCase(), name: `Tier ${token} ${label}`, colorHex: '#112233' } });
    tierIds.push(tier.id);
    return tier;
  };
  /** Polls until a backend is blocked on a row lock by a statement containing `fragment`; false on timeout. */
  const lockWaiterSeen = async (fragment: string, timeoutMs = 5000) => {
    for (const deadline = Date.now() + timeoutMs; Date.now() < deadline; await pause(25)) {
      const rows = await kit.prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE ${`%${fragment}%`}`;
      if (rows[0]!.n > 0) return true;
    }
    return false;
  };
  const dirtyAt = async () => (await kit.prisma.subEvent.findUniqueOrThrow({ where: { id: fx.subEvents.MS! }, select: { rankingDirtyAt: true } })).rankingDirtyAt;
  beforeAll(async () => {
    kit = await AuthTestKit.start();
    runner = kit.app.get(CommittedWriteRunner);
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    operator = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
    fx = await createEventFixtures(kit, admin, ['MS']);
    await new DrawFixtureKit(kit, admin, fx).addEntries(fx.subEvents.MS!, 0, 4);
    const created = await kit.write('post', `${API}/sub-events/${fx.subEvents.MS}/draws`, admin, { kind: 'MAIN' }).expect(201);
    drawId = created.body.data.id;
    await kit.write('post', `${API}/draws/${drawId}/publish`, admin, { expectedVersion: created.body.data.version }).expect(200);
  }, 120_000);

  afterAll(async () => {
    if (kit) {
      const matchIds = (await kit.prisma.match.findMany({ where: { eventId: fx?.eventId }, select: { id: true } })).map((m) => m.id);
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: matchIds } } });
      await cleanupDraws(kit, Object.values(fx?.subEvents ?? {}), fx?.eventId);
      await cleanupFixtures(kit, fx);
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: [...tierIds, ...listIds] } } });
      await kit.prisma.rankingList.deleteMany({ where: { id: { in: listIds } } });
      await kit.prisma.tier.deleteMany({ where: { id: { in: tierIds } } });
      await kit.close();
    }
    await removeOwn(queue, startedAt, token);
    await queue.close();
  }, 60_000);

  it('commits the work, returns the view read in the transaction and queues the tags after commit', async () => {
    const tier = await makeTier('a');
    const since = Date.now();
    const result = await runner.run(async (tx) => {
      const row = await tx.tier.update({ where: { id: tier.id }, data: { name: `Renamed ${token}` } });
      return { data: row, tags: [`event-${token}`], extra: { note: 'kept' } };
    });
    expect(result).toMatchObject({ data: { id: tier.id, name: `Renamed ${token}` }, note: 'kept' });
    expect(result.warnings).toBeUndefined();
    expect((await kit.prisma.tier.findUniqueOrThrow({ where: { id: tier.id } })).name).toBe(`Renamed ${token}`);
    await pause(50);
    expect((await tagsSince(queue, since, token)).has(`event-${token}`)).toBe(true);
  });

  it('answers with PUBLIC_REFRESH_DELAYED, not an error, when the tag builder throws after commit', async () => {
    const tier = await makeTier('b');
    const result = await runner.run(async (tx) => ({
      data: await tx.tier.update({ where: { id: tier.id }, data: { name: `Kept ${token}` } }),
      tags: () => {
        throw new Error('tag builder failed');
      },
    }));
    expect(result.warnings).toEqual([PUBLIC_REFRESH_DELAYED]);
    expect((await kit.prisma.tier.findUniqueOrThrow({ where: { id: tier.id } })).name).toBe(`Kept ${token}`);
  });

  it('rolls everything back when the work throws', async () => {
    const tier = await makeTier('c');
    const newCode = `N${token}c`.toUpperCase();
    const since = Date.now();
    await expect(
      runner.run(async (tx) => {
        await tx.tier.update({ where: { id: tier.id }, data: { name: `Lost ${token}` } });
        await tx.tier.create({ data: { code: newCode, name: `Lost new ${token}`, colorHex: '#112233' } });
        throw new Error('work failed');
      }),
    ).rejects.toThrow('work failed');
    expect((await kit.prisma.tier.findUniqueOrThrow({ where: { id: tier.id } })).name).toBe(`Tier ${token} c`);
    expect(await kit.prisma.tier.count({ where: { code: newCode } })).toBe(0);
    expect(await dirtyAt()).toBeNull();
    await pause(50);
    expect((await tagsSince(queue, since, token)).size).toBe(0);
  });

  it('marks ranking dirty in the same commit; a dead ranking queue adds RANKING_RECOMPUTE_DELAYED after the in-tx warnings', async () => {
    const offline = new RankingEnqueueService({ REDIS_URL: 'redis://127.0.0.1:1', QUEUE_PREFIX: `committed-offline-${token}` } as never);
    const deadRanking = new CommittedWriteRunner(kit.prisma, kit.app.get(RevalidationEnqueueService), offline);
    try {
      expect(await dirtyAt()).toBeNull();
      const result = await deadRanking.run(async () => ({ data: { ok: true }, rankingSubEventIds: [fx.subEvents.MS!], warnings: ['IN_TX_WARNING'] }));
      expect(result.warnings).toEqual(['IN_TX_WARNING', RANKING_RECOMPUTE_DELAYED]);
      expect(await dirtyAt()).not.toBeNull();
    } finally {
      await offline.onModuleDestroy();
      await kit.prisma.subEvent.update({ where: { id: fx.subEvents.MS! }, data: { rankingDirtyAt: null } });
    }
  });

  it('a match write whose post-commit detail read would fail still answers 200 (detail is read in the transaction)', async () => {
    const first = await kit.prisma.match.findFirstOrThrow({
      where: { drawId, round: { number: 1 }, side1EntryId: { not: null }, side2EntryId: { not: null } },
      orderBy: { orderInRound: 'asc' },
    });
    const query = kit.app.get(MatchQueryService);
    const original = query.detail.bind(query);
    // Fault injection on a non-DB seam: a read without the transaction client behaves like a pool timeout; DB and Redis stay real.
    const spy = vi.spyOn(query, 'detail').mockImplementation((id, client) => (client ? original(id, client) : Promise.reject(new Error('simulated pool timeout'))));
    try {
      const res = await kit.write('post', `${API}/matches/${first.id}/start`, operator, { expectedVersion: first.version });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toMatchObject({ id: first.id, status: 'LIVE' });
    } finally {
      spy.mockRestore();
    }
    expect((await kit.prisma.match.findUniqueOrThrow({ where: { id: first.id } })).status).toBe('LIVE');
  });

  it('builds catalog tags from the row version the write replaced, even when a concurrent rename holds the row', async () => {
    const codeA = `R${token}A`.toUpperCase();
    const codeB = `R${token}B`.toUpperCase();
    const codeC = `R${token}C`.toUpperCase();
    const created = await kit.write('post', `${API}/ranking-lists`, admin, { code: codeA, name: `List ${token}`, competitorKind: 'SINGLES', genderRule: 'MEN' });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const id = created.body.data.id as string;
    listIds.push(id);

    let held!: () => void;
    const holding = new Promise<void>((resolve) => (held = resolve));
    const since = Date.now();
    let waiterSeen = false;
    const concurrent = kit.prisma.$transaction(async (tx) => {
      await tx.rankingList.update({ where: { id }, data: { code: codeB } });
      held();
      // Release only once the PATCH is blocked on the row lock, so it cannot pass without taking the lock.
      waiterSeen = await lockWaiterSeen('FOR NO KEY UPDATE');
    });
    await holding;
    const patch = (async () => kit.write('patch', `${API}/ranking-lists/${id}`, admin, { code: codeC }))();
    const [, res] = await Promise.all([concurrent, patch]);
    expect(waiterSeen, 'PATCH waited on the row lock').toBe(true);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    await pause(50);
    const tags = await tagsSince(queue, since);
    expect(tags.has(`ranking-${codeB}`), 'ranking(B)').toBe(true);
    expect(tags.has(`ranking-${codeC}`), 'ranking(C)').toBe(true);
    expect(tags.has(`ranking-${codeA}`), 'ranking(A)').toBe(false);
  });

  it('a catalog delete waits for a concurrent insert that references the row, then refuses with IN_USE', async () => {
    const format = await kit.prisma.matchFormat.create({ data: { name: `Lock ${token}`, bestOf: 3, pointsPerGame: 21, winBy: 2, estimatedMinutes: 20, isDefault: false } });
    let held!: () => void;
    const holding = new Promise<void>((resolve) => (held = resolve));
    let waiterSeen = false;
    let roundId: string | undefined;
    try {
      const concurrent = kit.prisma.$transaction(async (tx) => {
        roundId = (await tx.round.create({ data: { drawId, scopeKey: `S9${token}`, number: 99, code: 'LK', matchFormatId: format.id } })).id;
        held();
        waiterSeen = await lockWaiterSeen('FOR UPDATE');
      });
      await holding;
      const del = (async () => kit.write('delete', `${API}/match-formats/${format.id}`, admin, {}))();
      const [, res] = await Promise.all([concurrent, del]);
      expect(waiterSeen, 'DELETE waited on the row lock').toBe(true);
      expect(res.status, JSON.stringify(res.body)).toBe(409);
      expect(res.body.error?.code ?? res.body.code).toBe('IN_USE');
      expect((await kit.prisma.round.findUniqueOrThrow({ where: { id: roundId! } })).matchFormatId).toBe(format.id);
    } finally {
      if (roundId) await kit.prisma.round.deleteMany({ where: { id: roundId } });
      await kit.prisma.auditLog.deleteMany({ where: { entityId: format.id } });
      await kit.prisma.matchFormat.deleteMany({ where: { id: format.id } });
    }
  });
});
