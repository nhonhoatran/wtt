// ELO ranking method: list form field and parameters, doubles lock, and the snapshot preview labels (real routes, mocked HTTP).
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

const ELO_LABEL = 'Điểm ELO (theo từng trận)';
const me = { id: 'admin', name: 'QA', email: 'qa@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } };
const list = (over = {}) => ({
  id: 'list-1', code: 'NAM', name: 'Nam', nameEn: null, competitorKind: 'SINGLES', genderRule: 'MEN', categoryId: null, category: null, validityDays: 365,
  groupStageByRank: false, order: 0, isActive: true, method: 'PLACEMENT', eloK: 32, eloInitialRating: 1500,
  unitTableEnabled: false, unitAggregation: 'ALL', unitTopN: null, unitTableKind: null, ...over,
});
const eloItem = { ledgerId: 'elo:e1', eventName: 'Giải Một', eventTypeCode: 'A', stageCode: null, points: 12, earnedAt: '2026-11-10', expiresAt: '2026-11-10', matches: 3, wins: 2, ratingAfter: 1512 };
const lossItem = { ...eloItem, ledgerId: 'elo:e0', eventName: 'Giải Không', points: -8, matches: 2, wins: 0, ratingAfter: 1500 };
const snapshot = (method) => ({
  id: 'snap-1', rankingListId: 'list-1', rankingList: { id: 'list-1', code: 'NAM', name: 'Nam' }, status: 'PUBLISHED', asOfDate: '2026-11-20', publishedAt: '2026-11-20T00:00:00Z',
  publishedById: null, publishedBy: null, _count: { rows: 1, unitRows: 0 }, dirtySubEvents: 0, unitAggregation: null, unitTopN: null, createdAt: '2026-11-20T00:00:00Z',
  method, eloK: method === 'ELO' ? 32 : null, eloInitialRating: method === 'ELO' ? 1500 : null,
});
const playerRow = (breakdown) => ({ playerId: 'p1', rank: 1, previousRank: null, movement: null, points: 1512, previousPoints: null, resultsCounted: 5, breakdown, player: { id: 'p1', code: 'P1', fullName: 'VĐV 1', club: null } });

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

async function editWith(initial, width = 1440) {
  const writes = [];
  const { page, errors } = await openPage(width, (route, request, endpoint) => {
    if (endpoint === '/admin/ranking-lists/list-1' && request.method() === 'GET') return route.fulfill({ json: { data: list(initial) } });
    if (endpoint === '/admin/ranking-lists/list-1') { writes.push(request.postDataJSON()); return route.fulfill({ json: { data: list(initial) } }); }
    return undefined;
  });
  await page.goto(`${origin}/ranking-lists/list-1/edit`);
  return { page, errors, writes };
}

test('PLACEMENT list keeps the unit block and shows no ELO fields', { timeout: 90_000 }, async () => {
  const { page, errors } = await editWith({});
  try {
    await expect(page.getByRole('radio', { name: 'Theo thành tích (vòng đạt)' })).toBeChecked();
    await expect(page.getByRole('switch', { name: 'Bảng xếp hạng đơn vị' })).toBeVisible();
    assert.equal(await page.getByLabel('Hệ số K').count(), 0);
    assert.equal(await page.getByLabel('Điểm khởi đầu').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('choosing ELO shows K and start rating with defaults, hides the unit block and sends the change', { timeout: 90_000 }, async () => {
  const { page, errors, writes } = await editWith({ unitTableEnabled: true, unitAggregation: 'ALL' });
  try {
    await page.getByRole('radio', { name: ELO_LABEL }).check();
    await expect(page.getByLabel('Hệ số K')).toHaveValue('32');
    await expect(page.getByLabel('Điểm khởi đầu')).toHaveValue('1500');
    await expect(page.getByRole('switch', { name: 'Bảng xếp hạng đơn vị' })).toBeHidden();
    await page.getByLabel('Hệ số K').fill('40');
    await page.getByRole('button', { name: 'Lưu' }).click();
    await expect.poll(() => writes.length).toBe(1);
    assert.equal(writes[0].method, 'ELO');
    assert.equal(writes[0].eloK, 40);
    assert.equal(writes[0].unitTableEnabled, false);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('a doubles list cannot pick ELO and says why', { timeout: 90_000 }, async () => {
  const { page, errors } = await editWith({ competitorKind: 'DOUBLES' });
  try {
    await expect(page.getByRole('radio', { name: ELO_LABEL })).toBeDisabled();
    await expect(page.getByText('Chỉ dùng cho bảng đơn.')).toBeVisible();
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('the ELO form does not scroll sideways at 390px', { timeout: 90_000 }, async () => {
  const { page, errors } = await editWith({ method: 'ELO', eloK: 24, eloInitialRating: 1400 }, 390);
  try {
    await expect(page.getByLabel('Hệ số K')).toHaveValue('24');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

async function openSnapshot(method, breakdown, width = 1440) {
  const opened = await openPage(width, (route, request, endpoint) => {
    if (endpoint === '/admin/ranking-snapshots/snap-1') return route.fulfill({ json: { data: snapshot(method) } });
    if (endpoint === '/admin/ranking-snapshots/snap-1/rows') return route.fulfill({ json: { data: [playerRow(breakdown)], total: 1, page: 1, pageSize: 20 } });
    return undefined;
  });
  await opened.page.goto(`${origin}/ranking-snapshots/snap-1`);
  await expect(opened.page.getByText('VĐV 1').first()).toBeVisible();
  return opened;
}

for (const width of [1440, 390]) {
  test(`an ELO snapshot relabels the columns and shows signed changes at ${width}px`, { timeout: 90_000 }, async () => {
    const { page, errors } = await openSnapshot('ELO', [eloItem, lossItem], width);
    try {
      await expect(page.getByRole('columnheader', { name: 'Điểm ELO' })).toBeVisible();
      await expect(page.getByRole('columnheader', { name: 'Số trận' })).toBeVisible();
      assert.equal(await page.getByRole('columnheader', { name: 'Số kết quả' }).count(), 0);
      await page.locator('.ant-table-row-expand-icon-collapsed').first().click();
      await expect(page.getByRole('columnheader', { name: 'Thay đổi' })).toBeVisible();
      await expect(page.getByRole('cell', { name: '+12', exact: true })).toBeVisible();
      await expect(page.getByRole('cell', { name: '−8', exact: true })).toBeVisible();
      assert.equal(await page.getByRole('columnheader', { name: 'Hiệu lực' }).count(), 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= width);
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  });
}

test('a PLACEMENT snapshot keeps the original column labels', { timeout: 90_000 }, async () => {
  const stage = { ledgerId: 'l1', eventName: 'Giải Hai', eventTypeCode: 'A', stageCode: 'W', points: 100, earnedAt: '2026-11-10', expiresAt: '2027-11-10' };
  const { page, errors } = await openSnapshot('PLACEMENT', [stage]);
  try {
    await expect(page.getByRole('columnheader', { name: 'Số kết quả' })).toBeVisible();
    assert.equal(await page.getByRole('columnheader', { name: 'Điểm ELO' }).count(), 0);
    await page.locator('.ant-table-row-expand-icon-collapsed').first().click();
    await expect(page.getByRole('columnheader', { name: 'Hiệu lực' })).toBeVisible();
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

async function openBoard(method, summary, width = 1440) {
  const { page, errors } = await openPage(width, (route, request, endpoint) => {
    if (endpoint === '/admin/ranking-snapshots/snap-1/summary') return route.fulfill({ json: { data: summary } });
    if (endpoint === '/admin/ranking-snapshots/snap-1/rows') return route.fulfill({ json: { data: [{ ...playerRow(method === 'ELO' ? [eloItem, lossItem] : []), previousPoints: 1490 }], total: 1, page: 1, pageSize: 20 } });
    if (endpoint === '/admin/ranking-snapshots') return route.fulfill({ json: { data: [snapshot(method)], total: 1 } });
    if (endpoint.startsWith('/admin/ranking-lists')) return route.fulfill({ json: { data: [{ id: 'list-1', code: 'NAM', name: 'Nam', isActive: true }], total: 1, page: 1, pageSize: 100 } });
    return undefined;
  });
  await page.goto(`${origin}/rankings`);
  await expect(page.getByText('VĐV 1').first()).toBeVisible();
  return { page, errors };
}

const previous = { id: 'snap-0', asOfDate: '2026-11-13', publishedAt: '2026-11-13T00:00:00Z' };

test('the ranking board of an ELO period uses ELO wording, a signed breakdown and no expiring-points card', { timeout: 90_000 }, async () => {
  const { page, errors } = await openBoard('ELO', { rows: 1, changed: 0, newcomers: 0, expiredPoints: null, previous });
  try {
    await expect(page.getByRole('columnheader', { name: 'Điểm ELO', exact: true })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Điểm ELO kỳ trước' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Số trận' })).toBeVisible();
    assert.equal(await page.getByRole('columnheader', { name: 'Số giải tính điểm' }).count(), 0);
    assert.equal(await page.getByText('Điểm hết hạn trong kỳ').count(), 0);
    await page.locator('.ant-table-row-expand-icon-collapsed').first().click();
    await expect(page.getByRole('cell', { name: '+12', exact: true })).toBeVisible();
    await expect(page.getByRole('cell', { name: '−8', exact: true })).toBeVisible();
    assert.equal(await page.getByRole('columnheader', { name: 'Hiệu lực' }).count(), 0);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('the ranking board of a PLACEMENT period keeps its wording and the expiring-points card', { timeout: 90_000 }, async () => {
  const { page, errors } = await openBoard('PLACEMENT', { rows: 1, changed: 0, newcomers: 0, expiredPoints: 0, previous });
  try {
    await expect(page.getByRole('columnheader', { name: 'Số giải tính điểm' })).toBeVisible();
    await expect(page.getByText('Điểm hết hạn trong kỳ')).toBeVisible();
    assert.equal(await page.getByRole('columnheader', { name: 'Điểm ELO', exact: true }).count(), 0);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('picking doubles while ELO is selected falls back to PLACEMENT and sends unitTableEnabled=false for a unit-table list', { timeout: 90_000 }, async () => {
  const { page, errors, writes } = await editWith({ unitTableEnabled: true, unitAggregation: 'ALL' });
  try {
    await page.getByRole('radio', { name: ELO_LABEL }).check();
    await page.getByRole('radio', { name: 'Đôi' }).check();
    await expect(page.getByRole('radio', { name: 'Theo thành tích (vòng đạt)' })).toBeChecked();
    await page.getByRole('button', { name: 'Lưu' }).click();
    await expect.poll(() => writes.length).toBe(1);
    assert.equal(writes[0].unitTableEnabled, false);
    assert.notEqual(writes[0].method, 'ELO');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});
