import { randomUUID } from 'node:crypto';
import { parseWorkerHeartbeat, workerHeartbeatKey } from '@kamito/shared';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startWorkerHeartbeat } from './worker-heartbeat.js';

describe('worker heartbeat (real Redis, owned prefix)', () => {
  const prefix = `kamito-tt:test:heartbeat-${randomUUID()}`;
  const key = workerHeartbeatKey(prefix);
  let redis: Redis;

  beforeAll(() => {
    redis = new Redis(process.env.REDIS_URL ?? '');
  });

  afterAll(async () => {
    await redis.del(key);
    await redis.quit();
  });

  it('writes the beat with the given TTL, refreshes it, and lets it expire once stopped', async () => {
    const heartbeat = startWorkerHeartbeat({ redis, queuePrefix: prefix, intervalMs: 100, ttlMs: 300, onError: (error) => { throw error; } });
    try {
      await vi.waitFor(async () => expect(await redis.get(key)).not.toBeNull());
      const first = parseWorkerHeartbeat(await redis.get(key));
      expect(first).toMatchObject({ redis: 'ready' });
      const ttl = await redis.pttl(key);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(300);
      await vi.waitFor(async () => expect(parseWorkerHeartbeat(await redis.get(key))?.at).toBeGreaterThan(first?.at ?? 0));
      expect(heartbeat.lastBeatAt()).toBeGreaterThan(0);
    } finally {
      heartbeat.stop();
    }
    await vi.waitFor(async () => expect(await redis.get(key)).toBeNull(), { timeout: 2_000 });
  });

  it('writes nothing while the connection is not ready, so the key expires', async () => {
    const calls: string[] = [];
    const heartbeat = startWorkerHeartbeat({
      redis: { status: 'reconnecting', set: async (k) => void calls.push(k) },
      queuePrefix: prefix,
      intervalMs: 20,
      ttlMs: 60,
      onError: () => undefined,
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
    heartbeat.stop();
    expect(calls).toEqual([]);
  });
});
