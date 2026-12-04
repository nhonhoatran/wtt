// The ranking board's own search and "changed only" switch must return to page 1 (real route, mocked HTTP).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const { chromium, expect } = createRequire(new URL('../../../client/package.json', import.meta.url))('@playwright/test');
const root = fileURLToPath(new URL('../../', import.meta.url));
let server, browser, origin;

before(async () => {
  server = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false, watch: null }, clearScreen: false });
  await server.listen();
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined, headless: true });
});

after(async () => { await browser?.close(); await server?.close(); });

const snapshot = {
  id: 'snap-1', rankingListId: 'list-1', rankingList: { id: 'list-1', code: 'NAM', name: 'Nam' }, status: 'PUBLISHED', asOfDate: '2026-11-20', publishedAt: '2026-11-20T00:00:00Z',
  publishedById: null, publishedBy: null, _count: { rows: 45 }, dirtySubEvents: 0, createdAt: '2026-11-20T00:00:00Z',
};
const row = (n) => ({
  playerId: `p${n}`, rank: n, previousRank: null, movement: null, points: 100 - n, previousPoints: null, resultsCounted: 1, breakdown: [],
  player: { id: `p${n}`, code: `P${n}`, fullName: `VĐV ${n}`, club: null },
});

test('searching and the changed-only switch ask for page 1 from page 2', { timeout: 90_000 }, async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [], lists = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname.replace('/api/v1', '');
    if (endpoint === '/auth/me') return route.fulfill({ json: { data: { id: 'admin', name: 'QA', email: 'qa@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } } } });
    if (endpoint.endsWith('/rows')) {
      lists.push(url.searchParams);
      const size = Number(url.searchParams.get('pageSize') ?? 20);
      const pageNo = Number(url.searchParams.get('page') ?? 1);
      const all = Array.from({ length: 45 }, (_, i) => row(i + 1));
      return route.fulfill({ json: { data: all.slice((pageNo - 1) * size, pageNo * size), total: 45, page: pageNo, pageSize: size } });
    }
    if (endpoint.endsWith('/summary')) return route.fulfill({ json: { data: { rows: 45, changed: 5, newcomers: 0, expiredPoints: 0, previous: { id: 'snap-0', asOfDate: '2026-11-13', publishedAt: '2026-11-13T00:00:00Z' } } } });
    if (endpoint === '/admin/ranking-snapshots') return route.fulfill({ json: { data: [snapshot], total: 1 } });
    if (endpoint.startsWith('/admin/ranking-lists')) return route.fulfill({ json: { data: [{ id: 'list-1', code: 'NAM', name: 'Nam', isActive: true }], total: 1, page: 1, pageSize: 100 } });
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  try {
    await page.goto(`${origin}/rankings`);
    await expect(page.getByText(/VĐV 1$/).first()).toBeVisible();
    await page.getByTitle('2', { exact: true }).click();
    await expect.poll(() => lists.at(-1).get('page')).toBe('2');
    await page.getByRole('switch', { name: 'Chỉ hiện VĐV có thay đổi' }).click();
    await expect.poll(() => lists.at(-1).get('filter[changed]')).toBe('true');
    assert.equal(lists.at(-1).get('page'), '1');

    await page.getByTitle('2', { exact: true }).click();
    await expect.poll(() => lists.at(-1).get('page')).toBe('2');
    await page.getByPlaceholder('Tìm theo tên, mã VĐV hoặc CLB').fill('VĐV');
    await expect.poll(() => lists.at(-1).get('q')).toBe('VĐV');
    assert.equal(lists.at(-1).get('page'), '1');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});
