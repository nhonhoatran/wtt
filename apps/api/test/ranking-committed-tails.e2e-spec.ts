import { QueueName, rankingRecomputeJob } from '@kamito/shared';
import { Queue } from 'bullmq';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RANKING_RECOMPUTE_DELAYED, RankingEnqueueService } from '../src/modules/ranking-jobs/ranking-enqueue.service.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { addRules, cleanupRankingWorld, createRankingWorld, dirtyAt, type RankingWorld } from './support/ranking-test-kit.js';

const API = '/api/v1/admin';

/** Ranking write tails through the committed-write runner: real Postgres + Redis, no worker running (jobs stay queued and are removed). */
describe('ranking post-commit tails (real Postgres + Redis)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let queue: Queue;
  let w: RankingWorld;
  const worlds: RankingWorld[] = [];
  const auditIds = (): string[] => [w.subEventId, w.listId, w.eventTypeId];
  const dedupId = () => rankingRecomputeJob(w.subEventId).opts.deduplication!.id;
  const queued = async () => (await queue.getJobs(['waiting', 'delayed', 'active', 'prioritized'], 0, 299, false)).filter((job) => job.data.subEventId === w.subEventId);
  const clearJobs = async () => {
    await Promise.all((await queued()).map((job) => job.remove().catch(() => undefined)));
    await queue.removeDeduplicationKey(dedupId()).catch(() => undefined);
  };
  const resetDirty = () => kit.prisma.subEvent.update({ where: { id: w.subEventId }, data: { rankingDirtyAt: null } });
  const enqueuer = () => kit.app.get(RankingEnqueueService);

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    queue = new Queue(QueueName.Ranking, { connection: { url: process.env.REDIS_URL }, prefix: process.env.QUEUE_PREFIX });
    w = await createRankingWorld(kit);
    worlds.push(w);
    await addRules(kit, w, [{ stageCode: 'W', points: 1000 }]);
  }, 60_000);

  afterEach(async () => {
    vi.restoreAllMocks();
    await clearJobs();
    await resetDirty();
  });

  afterAll(async () => {
    if (kit) {
      await kit.prisma.auditLog.deleteMany({ where: { OR: [{ entityId: { in: auditIds() } }, { action: 'ranking.rules.save', entityId: { startsWith: 'SINGLES:MAIN:2099-0' } }] } });
      await cleanupRankingWorld(kit, worlds);
      await kit.close();
    }
    await queue?.close();
  }, 60_000);

  it('a burst of recompute requests answers 202 each, keeps one queued job and never moves the dirty mark backwards', async () => {
    expect(await dirtyAt(kit, w.subEventId)).toBeNull();
    const burst = await Promise.all(Array.from({ length: 8 }, () => kit.write('post', `${API}/ranking/recompute`, cookie, { subEventId: w.subEventId })));
    expect(burst.map((res) => res.status)).toEqual(Array(8).fill(202));
    expect(burst.every((res) => res.body.data.subEventIds.length === 1 && !res.body.warnings)).toBe(true);
    expect(await queued()).toHaveLength(1);
    const first = await dirtyAt(kit, w.subEventId);
    expect(first).not.toBeNull();
    await kit.write('post', `${API}/ranking/recompute`, cookie, { subEventId: w.subEventId }).expect(202);
    expect(new Date((await dirtyAt(kit, w.subEventId))!.replace(' ', 'T') + 'Z').getTime()).toBeGreaterThan(new Date(first!.replace(' ', 'T') + 'Z').getTime());
    expect(await kit.prisma.auditLog.count({ where: { action: 'ranking.recompute', entityId: w.subEventId } })).toBe(9);
  });

  it('recompute request: an enqueue that fails after commit answers 202 with the delay warning and keeps the dirty mark and audit', async () => {
    vi.spyOn(enqueuer(), 'enqueueRecompute').mockRejectedValue(new Error('simulated queue failure'));
    const auditBefore = await kit.prisma.auditLog.count({ where: { action: 'ranking.recompute', entityId: w.subEventId } });
    const res = await kit.write('post', `${API}/ranking/recompute`, cookie, { subEventId: w.subEventId });
    expect(res.status, JSON.stringify(res.body)).toBe(202);
    expect(res.body).toMatchObject({ data: { subEventIds: [w.subEventId] }, warnings: [RANKING_RECOMPUTE_DELAYED] });
    expect(await dirtyAt(kit, w.subEventId)).not.toBeNull();
    expect(await kit.prisma.auditLog.count({ where: { action: 'ranking.recompute', entityId: w.subEventId } })).toBe(auditBefore + 1);
    expect(await queued()).toHaveLength(0);
  });

  it('recompute request: a dead ranking queue (warning from the producer) reaches the response and the mark stays', async () => {
    vi.spyOn(enqueuer(), 'enqueueRecompute').mockResolvedValue([RANKING_RECOMPUTE_DELAYED]);
    const res = await kit.write('post', `${API}/ranking/recompute`, cookie, { subEventId: w.subEventId }).expect(202);
    expect(res.body.warnings).toEqual([RANKING_RECOMPUTE_DELAYED]);
    expect(await dirtyAt(kit, w.subEventId)).not.toBeNull();
  });

  it('list edit that dirties its sub-events: enqueue failure after commit gives 200 + warning; the change and the mark are committed', async () => {
    vi.spyOn(enqueuer(), 'enqueueRecompute').mockRejectedValue(new Error('simulated queue failure'));
    const res = await kit.write('patch', `${API}/ranking-lists/${w.listId}`, cookie, { validityDays: 111 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.validityDays).toBe(111);
    expect(res.body.warnings).toEqual([RANKING_RECOMPUTE_DELAYED]);
    expect((await kit.prisma.rankingList.findUniqueOrThrow({ where: { id: w.listId } })).validityDays).toBe(111);
    expect(await dirtyAt(kit, w.subEventId)).not.toBeNull();
  });

  it('a rules change on the list queues exactly its assigned sub-events', async () => {
    const spy = vi.spyOn(enqueuer(), 'enqueueRecompute');
    await kit.write('patch', `${API}/ranking-lists/${w.listId}`, cookie, { validityDays: 112 }).expect(200);
    expect(spy).toHaveBeenLastCalledWith([w.subEventId]);
    expect(await queued()).toHaveLength(1);
    expect(await dirtyAt(kit, w.subEventId)).not.toBeNull();
  });

  it('a rename leaves an already-dirty sub-event untouched (same mark, nothing queued, no lock taken on it)', async () => {
    await kit.prisma.subEvent.update({ where: { id: w.subEventId }, data: { rankingDirtyAt: new Date('2099-01-01T00:00:00Z') } });
    const marked = await dirtyAt(kit, w.subEventId);
    const spy = vi.spyOn(enqueuer(), 'enqueueRecompute');
    await kit.write('patch', `${API}/ranking-lists/${w.listId}`, cookie, { name: `Renamed ${w.tag}` }).expect(200);
    expect(spy.mock.calls.flat(2)).toEqual([]);
    expect(await dirtyAt(kit, w.subEventId)).toBe(marked);
    expect(await queued()).toHaveLength(0);
  });

  it('rules save: enqueue failure after commit gives 200 + warning with the version and the dirty mark committed', async () => {
    vi.spyOn(enqueuer(), 'enqueueRecompute').mockRejectedValue(new Error('simulated queue failure'));
    const res = await kit.write('put', `${API}/ranking-rules/matrix`, cookie, {
      competitorKind: 'SINGLES', drawKind: 'MAIN', effectiveFrom: '2099-01-01', cells: [{ eventTypeId: w.eventTypeId, stageCode: 'W', points: 1200 }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ saved: 1, effectiveFrom: '2099-01-01', recomputeSubEvents: 1 });
    expect(res.body.warnings).toContain(RANKING_RECOMPUTE_DELAYED);
    expect(await kit.prisma.rankingPointsRule.count({ where: { eventTypeId: w.eventTypeId, points: 1200 } })).toBe(1);
    expect(await dirtyAt(kit, w.subEventId)).not.toBeNull();
  });

  it('rules save that fails inside the transaction leaves no rule, no dirty mark and no job', async () => {
    const res = await kit.write('put', `${API}/ranking-rules/matrix`, cookie, {
      competitorKind: 'SINGLES', drawKind: 'MAIN', effectiveFrom: '2099-02-01',
      cells: [{ eventTypeId: w.eventTypeId, stageCode: 'W', points: 1300 }, { eventTypeId: '00000000-0000-4000-8000-000000000000', stageCode: 'W', points: 1 }],
    });
    expect(res.status).toBe(422);
    expect(await kit.prisma.rankingPointsRule.count({ where: { eventTypeId: w.eventTypeId, points: 1300 } })).toBe(0);
    expect(await dirtyAt(kit, w.subEventId)).toBeNull();
    expect(await queued()).toHaveLength(0);
  });
});
