import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BULL_BOARD_PATH } from '../src/modules/queue/bull-board-mount.js';
import { AuthTestKit } from './support/auth-test-kit.js';

const QUEUES_API = `${BULL_BOARD_PATH}/api/queues`;
/** Nothing listens on port 1: stands in for a Redis that has been down since boot, without touching the shared server. */
const DEAD_REDIS_URL = 'redis://127.0.0.1:1';
const ANSWER_WITHIN_MS = 3_000;

describe('bull-board with Redis down since boot (real Postgres, dead Redis)', () => {
  let kit: AuthTestKit;
  let adminCookie: string;
  const savedRedisUrl = process.env.REDIS_URL;

  beforeAll(async () => {
    process.env.REDIS_URL = DEAD_REDIS_URL;
    try {
      kit = await AuthTestKit.start();
    } finally {
      if (savedRedisUrl === undefined) delete process.env.REDIS_URL;
      else process.env.REDIS_URL = savedRedisUrl;
    }
    adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
  }, 30_000);

  afterAll(async () => {
    await kit?.close();
  });

  it('answers an ADMIN dashboard API read with 503 QUEUES_UNAVAILABLE within 3 s', async () => {
    const started = Date.now();
    const res = await kit.get(QUEUES_API, adminCookie).expect(503);
    expect(Date.now() - started).toBeLessThan(ANSWER_WITHIN_MS);
    expect(res.body).toEqual({ error: { code: 'QUEUES_UNAVAILABLE', message: 'QUEUES_UNAVAILABLE' } });
  });

  it('answers a dashboard write with 503, never a driver message', async () => {
    const res = await kit.http
      .put(`${BULL_BOARD_PATH}/api/queues/maintenance/retry/failed`)
      .set('Cookie', adminCookie)
      .set('Origin', kit.origin)
      .expect(503);
    expect(JSON.stringify(res.body)).not.toMatch(/ECONNREFUSED|127\.0\.0\.1/);
  });

  it('still answers 401 to a signed-out caller, before any Redis state is revealed', async () => {
    const res = await kit.get(QUEUES_API).expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});
