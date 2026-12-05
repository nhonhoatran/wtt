import { createServer, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { publicCacheTags } from '@kamito/shared';
import { invalidatePublicResponses } from '../../src/lib/public-response-cache';
import { publicRedis } from '../../src/lib/public-redis';
import { resetSingleFlight } from '../../src/lib/public-single-flight';

if (!process.env.REDIS_URL && existsSync('../../.env')) process.loadEnvFile('../../.env');
const tag = `p40d-sitemap-${randomUUID().slice(0, 8)}`;
let server: Server;
let hits: string[] = [];
let loadSitemapEntries: typeof import('../../src/lib/sitemap').loadSitemapEntries;

const sitemap = { events: [{ slug: 'giai-a', updatedAt: '2026-12-01T00:00:00.000Z', tabs: { info: true, matches: true }, subEvents: [] }], articles: [], pages: [], videos: [], matches: [] };

beforeAll(async () => {
  if (!process.env.REDIS_URL) throw new Error('REDIS_URL required');
  // Own Redis namespace so the real cache is exercised without touching other keys.
  process.env.QUEUE_PREFIX = `kamito-tt:test:${tag}`;
  process.env.SSR_INTERNAL_SECRET = 'x';
  process.env.API_FETCH_TIMEOUT_MS = '5000';
  process.env.MATCHDAY_REVALIDATE_SECONDS = '30';
  process.env.PUBLIC_REVALIDATE_SECONDS = '300';
  process.env.PUBLIC_SITE_URL = 'https://example.test';
  server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname.replace(/^.*\/public/, '');
    hits.push(path);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ data: path === '/sitemap' ? sitemap : { items: [] } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  process.env.API_INTERNAL_URL = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  ({ loadSitemapEntries } = await import('../../src/lib/sitemap'));
});

beforeEach(async () => {
  resetSingleFlight();
  // Drop what earlier runs of this suite cached under the same key so the first load is a real miss.
  await invalidatePublicResponses([publicCacheTags.events(), publicCacheTags.settings()]);
  hits = [];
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

const sitemapFetches = () => hits.filter((path) => path === '/sitemap').length;

it('the index and every chunk read one cached corpus: one upstream /sitemap fetch within the TTL', async () => {
  const first = await loadSitemapEntries();
  const second = await loadSitemapEntries();
  const third = await loadSitemapEntries();
  expect(sitemapFetches()).toBe(1);
  expect(first.some((entry) => entry.url === 'https://example.test/vi/events/giai-a')).toBe(true);
  expect(second).toEqual(first);
  expect(third).toEqual(first);
});

it.each([
  ['events', publicCacheTags.events()],
  ['articles', publicCacheTags.articles()],
  ['videos', publicCacheTags.videos()],
  ['pages', publicCacheTags.pages()],
  ['rankings', publicCacheTags.rankings()],
  ['settings', publicCacheTags.settings()],
])('a %s tag revalidation refetches the corpus', async (_name, revalidated) => {
  await loadSitemapEntries();
  expect(sitemapFetches()).toBe(1);
  await invalidatePublicResponses([revalidated]);
  await loadSitemapEntries();
  expect(sitemapFetches()).toBe(2);
});
