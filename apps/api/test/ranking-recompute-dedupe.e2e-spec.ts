import { randomUUID } from 'node:crypto';
import { QueueName, rankingRecomputeJob } from '@kamito/shared';
import { Queue, Worker } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API_ENV } from '../src/common/config/app-config.module.js';
import type { ApiEnv } from '../src/common/config/env-schema.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { buildKnockout, playRounds } from './support/ranking-draw-builder.js';
import {
  addEntries,
  addRules,
  cleanupRankingWorld,
  createRankingWorld,
  dirtyAt,
  loadRankingProcessors,
  markDirtySql,
  type RankingDeps,
  type RankingProcessors,
  type RankingWorld,
} from './support/ranking-test-kit.js';
import { waitUntil } from './support/ranking-worker-kit.js';

describe('ranking recompute dedupe and clean skip (real Postgres + Redis)', () => {
  let kit: AuthTestKit;
  let processors: RankingProcessors;
  let queue: Queue;
  let redisUrl: string;
  // Owned prefix: obliterated at the end, never shares jobs with a dev worker or other specs.
  const prefix = `kamito-tt:test:p06-${randomUUID()}`;
  const worlds: RankingWorld[] = [];
  const deps = (): RankingDeps => ({ prisma: kit.prisma, enqueueRecompute: async () => {} });
  const ledgerCount = (w: RankingWorld) => kit.prisma.rankingPointsEarned.count({ where: { subEventId: w.subEventId } });

  async function playedFinal() {
    const w = await createRankingWorld(kit);
    worlds.push(w);
    await addRules(kit, w, [
      { stageCode: 'W', points: 1000 },
      { stageCode: 'F', points: 700 },
    ]);
    const { entryIds } = await addEntries(kit, w, 2);
    const built = await buildKnockout(kit, w, { slots: entryIds, codes: ['F'] });
    await playRounds(kit, built, () => 1);
    return w;
  }
  const add = (subEventId: string) => {
    const job = rankingRecomputeJob(subEventId);
    return queue.add(job.name, job.data, job.opts);
  };

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    processors = await loadRankingProcessors();
    redisUrl = kit.app.get<ApiEnv>(API_ENV).REDIS_URL;
    queue = new Queue(QueueName.Ranking, { connection: { url: redisUrl }, prefix });
  });
  afterAll(async () => {
    await queue.obliterate({ force: true }).catch(() => undefined);
    await queue.close();
    await cleanupRankingWorld(kit, worlds);
    await kit.close();
  });

  it('skipIfClean returns clean without touching the ledger; a dirty mark recomputes and clears', async () => {
    const w = await playedFinal();
    expect(await dirtyAt(kit, w.subEventId)).toBeNull();
    expect(await processors.recomputeSubEvent(deps(), w.subEventId, { skipIfClean: true })).toBe('clean');
    expect(await ledgerCount(w)).toBe(0);

    await markDirtySql(kit, w.subEventId);
    expect(await processors.recomputeSubEvent(deps(), w.subEventId, { skipIfClean: true })).toBe('recomputed');
    expect(await ledgerCount(w)).toBe(2);
    expect(await dirtyAt(kit, w.subEventId)).toBeNull();
  });

  it('a burst of enqueues without a worker leaves one waiting job', async () => {
    const subEventId = randomUUID();
    await Promise.all(Array.from({ length: 5 }, () => add(subEventId)));
    const waiting = (await queue.getJobs(['waiting'])).filter((job) => job.data.subEventId === subEventId);
    expect(waiting).toHaveLength(1);
    await Promise.all(waiting.map((job) => job.remove()));
  });

  it('an enqueue during an active run becomes exactly one follow-up run', async () => {
    const subEventId = randomUUID();
    let runs = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const worker = new Worker(
      QueueName.Ranking,
      async (job) => {
        if (job.data.subEventId !== subEventId) return;
        runs += 1;
        if (runs === 1) await gate;
      },
      { connection: { url: redisUrl }, prefix, concurrency: 4 },
    );
    try {
      await worker.waitUntilReady();
      await add(subEventId);
      await waitUntil(() => runs === 1, 'job A active');
      await add(subEventId);
      await add(subEventId);
      release();
      await waitUntil(() => runs === 2, 'follow-up run');
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(runs).toBe(2);
    } finally {
      release();
      await worker.close();
    }
  });
});
