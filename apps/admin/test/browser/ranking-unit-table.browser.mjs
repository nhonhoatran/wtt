// Unit ranking table: list form switch and rule fields, and the "Đơn vị" tab of the snapshot preview (real routes, mocked HTTP).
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

const me = { id: 'admin', name: 'QA', email: 'qa@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } };
const list = (over = {}) => ({
  id: 'list-1', code: 'NAM', name: 'Nam', nameEn: null, competitorKind: 'SINGLES', genderRule: 'MEN', categoryId: null, category: null, validityDays: 365,
  groupStageByRank: false, order: 0, isActive: true, unitTableEnabled: false, unitAggregation: 'ALL', unitTopN: null, unitTableKind: null, ...over,
});
const snapshot = (unitRows) => ({
  id: 'snap-1', rankingListId: 'list-1', rankingList: { id: 'list-1', code: 'NAM', name: 'Nam' }, status: 'PUBLISHED', asOfDate: '2026-11-20', publishedAt: '2026-11-20T00:00:00Z',
  publishedById: null, publishedBy: null, _count: { rows: 1, unitRows }, dirtySubEvents: 0, unitAggregation: unitRows ? 'ALL' : null, unitTopN: null, createdAt: '2026-11-20T00:00:00Z',
});
const playerRow = { playerId: 'p1', rank: 1, previousRank: null, movement: null, points: 100, previousPoints: null, resultsCounted: 1, breakdown: [], player: { id: 'p1', code: 'P1', fullName: 'VĐV 1', club: null } };
const unitRow = {
  unitId: 'u1', unitCode: 'HN', unitName: 'Hà Nội', unitKind: 'PROVINCE', rank: 1, previousRank: null, movement: null, points: 160, playersCounted: 1,
  contributors: [
    { playerId: 'p1', points: 100, results: 2, counted: true, player: { id: 'p1', code: 'P1', fullName: 'VĐV Một' } },
    { playerId: 'p2', points: 60, results: 1, counted: false, player: { id: 'p2', code: 'P2', fullName: 'VĐV Hai' } },
  ],
};

async function openPage(width, handler) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.replace('/api/v1', '');
    if (endpoint === '/auth/me') return route.fulfill({ json: { data: me } });
    return handler(route, request, endpoint) ?? route.fulfill({ json: { data: [], total: 0, page: 1, pageSize: 20 } });
  });
  return { page, errors };
}

async function saveWith(initial) {
  const writes = [];
  const { page, errors } = await openPage(1440, (route, request, endpoint) => {
    if (endpoint === '/admin/ranking-lists/list-1' && request.method() === 'GET') return route.fulfill({ json: { data: list(initial) } });
    if (endpoint === '/admin/ranking-lists/list-1') { writes.push(request.postDataJSON()); return route.fulfill({ json: { data: list(initial) } }); }
    return undefined;
  });
  await page.goto(`${origin}/ranking-lists/list-1/edit`);
  return { page, errors, writes };
}

test('switch reveals the rule fields and TOP_N sends the player count', { timeout: 90_000 }, async () => {
  const { page, errors, writes } = await saveWith({});
  try {
    const toggle = page.getByRole('switch', { name: 'Bảng xếp hạng đơn vị' });
    await toggle.waitFor();
    assert.equal(await page.getByText('Cách cộng điểm đơn vị').count(), 0);
    assert.equal(await page.getByText('Loại đơn vị').count(), 0);
    await toggle.click();
    await expect(page.getByText('Cách cộng điểm đơn vị')).toBeVisible();
    assert.equal(await page.getByLabel('Số VĐV được tính').count(), 0);
    await page.getByRole('radio', { name: 'Cộng điểm N VĐV cao nhất' }).check();
    await page.getByLabel('Số VĐV được tính').fill('3');
    await page.getByRole('button', { name: 'Lưu' }).click();
    await expect.poll(() => writes.length).toBe(1);
    assert.equal(writes[0].unitTableEnabled, true);
    assert.equal(writes[0].unitAggregation, 'TOP_N');
    assert.equal(writes[0].unitTopN, 3);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('switching off hides the fields and sends only the disabled flag', { timeout: 90_000 }, async () => {
  const { page, errors, writes } = await saveWith({ unitTableEnabled: true, unitAggregation: 'TOP_N', unitTopN: 5 });
  try {
    const toggle = page.getByRole('switch', { name: 'Bảng xếp hạng đơn vị' });
    await expect(page.getByLabel('Số VĐV được tính')).toHaveValue('5');
    await toggle.click();
    await expect(page.getByText('Cách cộng điểm đơn vị')).toBeHidden();
    await page.getByRole('button', { name: 'Lưu' }).click();
    await expect.poll(() => writes.length).toBe(1);
    assert.equal(writes[0].unitTableEnabled, false);
    assert.equal('unitAggregation' in writes[0], false);
    assert.equal('unitTopN' in writes[0], false);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

async function openSnapshot(width, unitRows) {
  const unitRequests = [];
  const opened = await openPage(width, (route, request, endpoint) => {
    if (endpoint === '/admin/ranking-snapshots/snap-1') return route.fulfill({ json: { data: snapshot(unitRows) } });
    if (endpoint === '/admin/ranking-snapshots/snap-1/rows') return route.fulfill({ json: { data: [playerRow], total: 1, page: 1, pageSize: 20 } });
    if (endpoint === '/admin/ranking-snapshots/snap-1/unit-rows') { unitRequests.push(endpoint); return route.fulfill({ json: { data: [unitRow], total: 1, page: 1, pageSize: 20 } }); }
    return undefined;
  });
  await opened.page.goto(`${origin}/ranking-snapshots/snap-1`);
  await expect(opened.page.getByText('VĐV 1').first()).toBeVisible();
  return { ...opened, unitRequests };
}

test('a snapshot without unit rows has no tabs and never asks for unit rows', { timeout: 90_000 }, async () => {
  const { page, errors, unitRequests } = await openSnapshot(1440, 0);
  try {
    assert.equal(await page.getByRole('tab').count(), 0);
    assert.equal(await page.getByText('Số đơn vị').count(), 0);
    assert.deepEqual(unitRequests, []);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

for (const width of [1440, 390]) {
  test(`the "Đơn vị" tab lists units and expands contributors at ${width}px`, { timeout: 90_000 }, async () => {
    const { page, errors } = await openSnapshot(width, 1);
    try {
      await expect(page.getByText('Số đơn vị')).toBeVisible();
      await expect(page.getByText('Cách cộng điểm đơn vị')).toBeVisible();
      await page.getByRole('tab', { name: 'Đơn vị' }).click();
      await expect(page.getByText('HN · Hà Nội')).toBeVisible();
      await expect(page.getByText('Tỉnh/Thành phố').first()).toBeVisible();
      await page.locator('.ant-tabs-tabpane-active .ant-table-row-expand-icon-collapsed').first().click();
      await expect(page.getByText('P2 – VĐV Hai')).toBeVisible();
      assert.ok(await page.getByRole('cell', { name: 'Không', exact: true }).isVisible());
      assert.ok(await page.getByRole('cell', { name: 'Có', exact: true }).isVisible());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= width);
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  });
}

test('Top N pre-fills 5 as a suggestion and the phase 08 options show only with the table on', { timeout: 90_000 }, async () => {
  const { page, errors, writes } = await saveWith({ unitPairCounting: 'PER_PLAYER', unitKindFallback: false, unitIncludeHidden: true });
  try {
    const toggle = page.getByRole('switch', { name: 'Bảng xếp hạng đơn vị' });
    await toggle.waitFor();
    assert.equal(await page.getByText('Đôi cùng đơn vị').count(), 0);
    assert.equal(await page.getByText('Xếp hạng đơn vị đang ẩn').count(), 0);
    await toggle.click();
    await expect(page.getByText('Đôi cùng đơn vị', { exact: true })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Xếp hạng đơn vị đang ẩn' })).toBeChecked();
    // The fallback only makes sense with a kind filter.
    assert.equal(await page.getByText('Điểm của đơn vị khác loại').count(), 0);
    await page.getByRole('radio', { name: 'Cộng điểm N VĐV cao nhất' }).check();
    await expect(page.getByLabel('Số VĐV được tính')).toHaveValue('5');
    await page.getByRole('radio', { name: 'Đôi cùng đơn vị chỉ tính một lần' }).check();
    await page.getByRole('switch', { name: 'Xếp hạng đơn vị đang ẩn' }).click();
    await page.getByRole('combobox').last().click();
    await page.getByTitle('Câu lạc bộ').click();
    await page.getByRole('switch', { name: 'Điểm của đơn vị khác loại' }).click();
    await page.getByRole('button', { name: 'Lưu' }).click();
    await expect.poll(() => writes.length).toBe(1);
    assert.deepEqual([writes[0].unitTopN, writes[0].unitPairCounting, writes[0].unitIncludeHidden, writes[0].unitKindFallback, writes[0].unitTableKind], [5, 'ONCE_PER_UNIT', false, true, 'CLUB']);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('the snapshot preview names the unit options that differ from the defaults', { timeout: 90_000 }, async () => {
  const { page, errors } = await openPage(1440, (route, request, endpoint) => {
    if (endpoint === '/admin/ranking-snapshots/snap-1') return route.fulfill({ json: { data: { ...snapshot(1), unitPairCounting: 'ONCE_PER_UNIT', unitKindFallback: false, unitIncludeHidden: false } } });
    if (endpoint === '/admin/ranking-snapshots/snap-1/rows') return route.fulfill({ json: { data: [playerRow], total: 1, page: 1, pageSize: 20 } });
    return undefined;
  });
  try {
    await page.goto(`${origin}/ranking-snapshots/snap-1`);
    await expect(page.getByText('Quy tắc đơn vị khác mặc định')).toBeVisible();
    await expect(page.getByText('Đôi cùng đơn vị chỉ tính một lần (lấy điểm cao hơn của hai VĐV).')).toBeVisible();
    await expect(page.getByText('Đơn vị đang ẩn không được xếp hạng.')).toBeVisible();
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});
