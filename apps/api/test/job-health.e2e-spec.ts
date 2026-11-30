import { randomUUID } from 'node:crypto';
import { QueueName, workerHeartbeatKey } from '@kamito/shared';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JobHealthService } from '../src/modules/health/job-health.service.js';
import { AuthTestKit } from './support/auth-test-kit.js';

const SENTINEL = 'person@example.test';

describe('job health (real Redis, owned queue prefix)', () => {
  const prefix = `kamito-tt:test:job-health-${randomUUID()}`;
  let kit: AuthTestKit;
  let redis: Redis;
  let jobs: JobHealthService;
  let adminCookie: string;
  let operatorCookie: string;
  const queues: Queue[] = [];
  const workers: Worker<unknown, unknown>[] = [];

  const openQueue = (name: string) => {
    const queue = new Queue(name, { connection: redis, prefix });
    queues.push(queue);
    return queue;
  };
  const beat = (ageMs = 0) => redis.set(workerHeartbeatKey(prefix), JSON.stringify({ at: Date.now() - ageMs, startedAt: Date.now() - 60_000, redis: 'ready' }), 'PX', 60_000);
  const fresh = () => jobs.clearCache();

  beforeAll(async () => {
    process.env.QUEUE_PREFIX = prefix;
    process.env.JOB_ALERT_FAILED_THRESHOLD = '1';
    process.env.JOB_ALERT_REVALIDATE_BACKLOG = '1';
    process.env.WORKER_HEARTBEAT_STALE_SECONDS = '60';
    redis = new Redis(process.env.REDIS_URL ?? '', { maxRetriesPerRequest: null });
    kit = await AuthTestKit.start();
    jobs = kit.app.get(JobHealthService);
    adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    operatorCookie = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
  });

  afterAll(async () => {
    await Promise.all(workers.map((worker) => worker.close()));
    for (const queue of queues) await queue.obliterate({ force: true });
    await Promise.all(queues.map((queue) => queue.close()));
    await redis.del(workerHeartbeatKey(prefix));
    await redis.quit();
    await kit.close();
  });

  it('no beat: /health/jobs is 503 WORKER_STALE and readiness is degraded (still 200)', async () => {
    const res = await kit.get('/api/v1/health/jobs').expect(503);
    expect(res.body).toEqual({ status: 'alert', reasons: ['WORKER_STALE'] });
    const ready = await kit.get('/api/v1/health/ready').expect(200);
    expect(ready.body.status).toBe('degraded');
    expect(ready.body.checks.worker).toMatchObject({ status: 'degraded' });
  });

  it('a stale beat alerts, a fresh beat clears it and readiness returns to ready', async () => {
    await beat(120_000);
    fresh();
    expect((await kit.get('/api/v1/health/jobs').expect(503)).body.reasons).toEqual(['WORKER_STALE']);
    await beat();
    fresh();
    expect((await kit.get('/api/v1/health/jobs').expect(200)).body).toEqual({ status: 'ok' });
    const ready = await kit.get('/api/v1/health/ready').expect(200);
    expect(ready.body.status).toBe('ready');
    expect(ready.body.checks.worker).toEqual({ status: 'up' });
  });

  it('a job that fails for good raises FAILED_JOBS and is counted, without any job data in the answers', async () => {
    const maintenance = openQueue(QueueName.Maintenance);
    const failed = new Promise<void>((resolve) => {
      const worker = new Worker<unknown, unknown>(QueueName.Maintenance, async () => { throw new Error(SENTINEL); }, { connection: redis, prefix });
      worker.on('failed', () => resolve());
      workers.push(worker);
    });
    await maintenance.add('sentinel-job', { who: SENTINEL }, { attempts: 1, removeOnFail: { count: 50 } });
    await failed;
    fresh();
    const alert = await kit.get('/api/v1/health/jobs').expect(503);
    expect(alert.body).toEqual({ status: 'alert', reasons: ['FAILED_JOBS'] });

    const admin = await kit.get('/api/v1/admin/job-health', adminCookie).expect(200);
    const row = admin.body.data.queues.find((queue: { name: string }) => queue.name === QueueName.Maintenance);
    expect(row.failed).toBeGreaterThanOrEqual(1);
    expect(admin.body.data.queues.map((queue: { name: string }) => queue.name).sort()).toEqual(Object.values(QueueName).sort());
    expect(admin.body.data.worker.status).toBe('up');
    expect(Object.keys(row).sort()).toEqual(['failed', 'name', 'waiting']);
    for (const text of [JSON.stringify(admin.body), JSON.stringify(alert.body)]) {
      expect(text).not.toContain(SENTINEL);
      expect(text).not.toContain('sentinel-job');
    }
  });

  it('a revalidate backlog at the threshold raises REVALIDATE_BACKLOG', async () => {
    await openQueue(QueueName.Revalidate).add('revalidate-tags', { tags: ['x'] });
    fresh();
    const res = await kit.get('/api/v1/health/jobs').expect(503);
    expect(res.body.reasons).toContain('REVALIDATE_BACKLOG');
  });

  it('/admin/job-health is ADMIN-only: operator 403, signed out 401', async () => {
    await kit.get('/api/v1/admin/job-health', operatorCookie).expect(403);
    await kit.get('/api/v1/admin/job-health').expect(401);
  });
});
