import { createServer, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { publicGet } from '../../src/lib/api-client';
import { invalidatePublicResponses, sharedPublicCache } from '../../src/lib/public-response-cache';
import { publicRedis } from '../../src/lib/public-redis';
import { resetSingleFlight } from '../../src/lib/public-single-flight';

if (!process.env.REDIS_URL && existsSync('../../.env')) process.loadEnvFile('../../.env');
const tag = `p16-gen-${randomUUID().slice(0, 8)}`;
let server: Server;
const hits: { release: (body: string) => void }[] = [];

beforeAll(async () => {
  if (!process.env.REDIS_URL) throw new Error('REDIS_URL required');
  // Own Redis namespace so the real cache is exercised without touching other keys.
  process.env.QUEUE_PREFIX = `kamito-tt:test:${tag}`;
  process.env.SSR_INTERNAL_SECRET = 'x';
  process.env.API_FETCH_TIMEOUT_MS = '5000';
  process.env.MATCHDAY_REVALIDATE_SECONDS = '30';
  process.env.PUBLIC_REVALIDATE_SECONDS = '300';
  server = createServer((_req, res) => {
    hits.push({ release: (body) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ data: body })); } });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  process.env.API_INTERNAL_URL = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  resetSingleFlight();
});

afterAll(async () => {
  const redis = publicRedis();
  if (redis) {
    const keys = await redis.keys(`${process.env.QUEUE_PREFIX}:*`);
    if (keys.length) await redis.del(...keys);
    await redis.quit();
  }
  await new Promise((resolve) => server.close(resolve));
});

const until = async (check: () => boolean) => {
  const deadline = Date.now() + 5_000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

it('a request made after a revalidation does not join a fetch that started before it', async () => {
  expect(sharedPublicCache()).not.toBeNull();
  const before = publicGet<string>('/x', { tags: [tag], policy: 'matchday' });
  await until(() => hits.length === 1);
  await invalidatePublicResponses([tag]);
  const after = publicGet<string>('/x', { tags: [tag], policy: 'matchday' });
  await until(() => hits.length === 2);
  hits[0]!.release('old');
  hits[1]!.release('new');
  expect(await before).toBe('old');
  expect(await after).toBe('new');
});
