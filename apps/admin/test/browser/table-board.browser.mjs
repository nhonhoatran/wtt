// HQ table board ("Bàn" hub tab): LIVE / next / then per table, badges, one-tap start with the busy warning, 15 s refresh. Real /events/:id route; Playwright routes stand in for the HTTP server only.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { artifacts, expect, useHarness } from './request-foundation-support.mjs';

const harness = useHarness();
const ZONE = 'Asia/Ho_Chi_Minh';
const ME = { id: 'admin', name: 'Browser QA', email: 'browser@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } };
const EVENT = (lifecycle) => ({
  id: 'e1', slug: 'qa', name: 'Giải QA', nameEn: null, shortName: null, lifecycle, timezone: ZONE, startDate: '2026-11-30', endDate: '2026-12-02', publishStatus: 'PUBLISHED', isCancelled: false, isFeatured: false,
  eventType: { id: 'et', name: 'Giải QA', colorHex: null, tier: { colorHex: '#1677ff' } }, venue: null, bannerMedia: null, _count: { subEvents: 1 },
});
const TABLES = [{ tableId: 't1', code: 'T1', displayName: null, order: 1 }, { tableId: 't2', code: 'T2', displayName: null, order: 2 }];
const clock = (iso) => new Intl.DateTimeFormat('vi-VN', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const side = (id, name) => ({ id, displayName: name, seed: null, players: [{ id: `p-${id}`, fullName: name, club: null }] });
/** `a` is the first side's player id; sharing it between two matches makes that player busy. */
const match = (number, tableId, order, status, extra = {}) => ({
  id: `m${number}`, matchNo: number, eventId: 'e1', subEventId: 's1', subEventCode: 'MS', subEventName: null, drawKind: 'MAIN', roundCode: 'R16', roundNumber: 1, groupCode: null,
  status, resultType: null, winnerSide: null, games1: null, games2: null, side1: side(extra.a ?? `a${number}`, `Vận động viên A${number}`), side2: side(`b${number}`, `Vận động viên B${number}`),
  ready: true, version: 1, sessionId: 'ss1', tableId, tableCode: tableId.toUpperCase(), tableName: null, orderInSession: order, scheduledAt: extra.scheduledAt ?? null, startedAt: extra.startedAt ?? null,
});

/** `rows(now)` replaces the default four matches (T1: LIVE #1, late #2, #3; T2: #4 whose player is LIVE on T1). */
async function open(width, { lifecycle = 'ONGOING', start = null, rows = null } = {}) {
  const context = await harness.browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 600, hasTouch: width < 600 });
  const page = await context.newPage();
  const now = Date.now();
  const startedAt = new Date(now - 30 * 60_000).toISOString();
  const state = {
    pageErrors: [], reads: 0, starts: [],
    matches: rows ? rows(now) : [
      match(1, 't1', 1, 'LIVE', { a: 'shared', startedAt }),
      match(2, 't1', 2, 'SCHEDULED', { scheduledAt: new Date(now - 20 * 60_000).toISOString() }),
      match(3, 't1', 3, 'SCHEDULED'),
      match(4, 't2', 1, 'SCHEDULED', { a: 'shared' }),
    ],
    startedAt,
  };
  page.on('pageerror', (error) => state.pageErrors.push(error.message));
  await page.clock.install();
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.replace('/api/v1', '');
    if (endpoint === '/auth/me') return route.fulfill({ json: { data: ME } });
    if (endpoint === '/admin/events/e1') return route.fulfill({ json: { data: EVENT(lifecycle) } });
    if (endpoint === '/admin/events/e1/progress') {
      return route.fulfill({ json: { data: { subEvents: 1, entries: { confirmed: 8, subEventsReady: 1 }, draws: { subEventsDone: 1, subEventsStarted: 1, total: 1 }, matches: { total: 4, scheduled: 4, official: 0 } } } });
    }
    if (endpoint === '/admin/events/e1/sessions') {
      return route.fulfill({ json: { data: [{ id: 'ss1', eventId: 'e1', venueId: null, date: today(), code: 'S1', name: null, nameEn: null, startTime: '08:00', endTime: null, tables: TABLES, matchCount: 4 }] } });
    }
    if (endpoint === '/admin/events/e1/matches') {
      state.reads += 1;
      return route.fulfill({ json: { data: state.matches, total: state.matches.length, page: 1, pageSize: 50, truncated: false } });
    }
    if (request.method() === 'POST' && /^\/admin\/matches\/m\d+\/start$/.test(endpoint)) {
      state.starts.push(endpoint);
      const id = endpoint.split('/')[3];
      state.matches = state.matches.map((row) => (row.id === id ? { ...row, status: 'LIVE', startedAt: new Date().toISOString(), version: 2 } : row));
      return route.fulfill({ json: { data: state.matches.find((row) => row.id === id), warnings: start } });
    }
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}/events/e1`);
  return { page, context, state };
}

const lane = (page, name) => page.getByRole('region', { name, exact: true });

for (const width of [390, 1440]) {
  test(`an ongoing hub opens on the Bàn tab with LIVE / next / then, badges and links at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, context, state } = await open(width);
    try {
      await expect(page.getByRole('tab', { name: 'Bàn', exact: true })).toHaveAttribute('aria-selected', 'true');
      const tabs = await page.getByRole('tab').allTextContents();
      assert.equal(tabs.indexOf('Bàn'), tabs.indexOf('Lịch thi đấu') + 1);
      const one = lane(page, 'T1');
      await expect(one.getByText(`Đang đấu từ ${clock(state.startedAt)}`)).toBeVisible();
      await expect(one.getByText('Vận động viên A1', { exact: true })).toBeVisible();
      await expect(one.getByText('Trận kế tiếp')).toBeVisible();
      await expect(one.getByText('Vận động viên A2', { exact: true })).toBeVisible();
      await expect(one.getByText('Sau đó')).toBeVisible();
      await expect(one.getByText('Vận động viên A3', { exact: true })).toBeVisible();
      await expect(one.getByText('Chậm ~20 phút')).toBeVisible();
      const two = lane(page, 'T2');
      const busy = two.getByRole('note', { name: 'Vận động viên A1 đang đấu ở T1' });
      await expect(busy).toHaveText('VĐV đang đấu ở T1');
      await busy.focus();
      await expect(page.getByRole('tooltip', { name: 'Vận động viên A1' })).toBeVisible();
      await expect(two.getByText('Bàn trống')).toBeVisible();
      await expect(page.getByText(/^Cập nhật \d\d:\d\d:\d\d$/)).toBeVisible();
      await page.screenshot({ path: path.join(artifacts, `${width}-table-board.png`), fullPage: true });
      await one.getByRole('link', { name: /Nhập/ }).first().click();
      await expect(page).toHaveURL(/\/results\?event=e1&match=m1$/);
      assert.deepEqual(state.pageErrors, []);
    } finally { await context.close(); }
  });
}

test('Bắt đầu posts the start, shows the busy warning and the board updates at once (no 15 s wait)', { timeout: 60_000 }, async () => {
  const { page, context, state } = await open(1440, { start: ['PLAYER_BUSY'] });
  try {
    const two = lane(page, 'T2');
    await expect(two.getByText('Vận động viên A4', { exact: true })).toBeVisible();
    const before = state.reads;
    await two.getByRole('button', { name: 'Bắt đầu' }).click();
    await expect(page.getByText('Có VĐV đang đấu ở bàn khác')).toBeVisible();
    assert.deepEqual(state.starts, ['/admin/matches/m4/start']);
    await expect(two.getByText(/^Đang đấu từ \d\d:\d\d$/)).toBeVisible();
    await expect(two.getByText('Bàn trống')).toBeHidden();
    assert.ok(state.reads > before, 'board refetched after the start');
    assert.deepEqual(state.pageErrors, []);
  } finally { await context.close(); }
});

test('a poll 15 s later updates a card', { timeout: 60_000 }, async () => {
  const { page, context, state } = await open(1440);
  try {
    const one = lane(page, 'T1');
    await expect(one.getByText('Vận động viên A2', { exact: true })).toBeVisible();
    state.matches = state.matches.map((row) => (row.id === 'm1' ? { ...row, status: 'OFFICIAL' } : row));
    await page.clock.runFor(15_000);
    await expect(one.getByText('Bàn trống')).toBeVisible();
    await expect(one.getByText(/^Đang đấu/)).toBeHidden();
  } finally { await context.close(); }
});

test('Chậm ~N phút advances while the polled rows stay identical', { timeout: 90_000 }, async () => {
  const { page, context, state } = await open(1440, {
    rows: (now) => [match(1, 't1', 1, 'LIVE', { startedAt: new Date(now - 60_000).toISOString() }), match(2, 't1', 2, 'SCHEDULED', { scheduledAt: new Date(now + 60_000).toISOString() })],
  });
  try {
    const one = lane(page, 'T1');
    await expect(one.getByText('Vận động viên A2', { exact: true })).toBeVisible();
    await expect(one.getByText(/^Chậm/)).toBeHidden();
    const tick = async (times) => {
      for (let i = 0; i < times; i += 1) {
        const before = state.reads;
        await page.clock.runFor(15_000);
        await expect.poll(() => state.reads).toBeGreaterThan(before);
      }
    };
    await tick(8);
    await expect(one.getByText(/^Chậm ~[12] phút$/)).toBeVisible();
    await tick(8);
    await expect(one.getByText(/^Chậm ~[34] phút$/)).toBeVisible();
  } finally { await context.close(); }
});

test('two LIVE matches on one table are both shown with their own link; a not-ready match offers Xem; a finished table says so', { timeout: 60_000 }, async () => {
  const { page, context } = await open(1440, {
    rows: (now) => [
      match(1, 't1', 1, 'LIVE', { startedAt: new Date(now - 40 * 60_000).toISOString() }),
      match(5, 't1', 2, 'LIVE', { startedAt: new Date(now - 5 * 60_000).toISOString() }),
      { ...match(6, 't1', 3, 'SCHEDULED'), ready: false, side2: null },
      match(7, 't2', 1, 'OFFICIAL'),
    ],
  });
  try {
    const one = lane(page, 'T1');
    await expect(one.getByText('Vận động viên A1', { exact: true })).toBeVisible();
    await expect(one.getByText('Vận động viên A5', { exact: true })).toBeVisible();
    await expect(one.getByText(/^Đang đấu từ/)).toHaveCount(2);
    await expect(one.getByRole('link', { name: /Nhập/ })).toHaveCount(2);
    await expect(one.getByRole('link', { name: /Xem/ })).toHaveCount(1);
    await expect(lane(page, 'T2').getByText('Không còn trận')).toBeVisible();
  } finally { await context.close(); }
});

test('a session with tables but no matches shows one Empty, not a card per table', { timeout: 60_000 }, async () => {
  const { page, context } = await open(1440, { rows: () => [] });
  try {
    await expect(page.getByText('Buổi này chưa có trận')).toBeVisible();
    await expect(page.getByRole('region', { name: 'T1', exact: true })).toHaveCount(0);
  } finally { await context.close(); }
});

test('a completed event keeps the hub on Thông tin but the Bàn tab is still there', { timeout: 60_000 }, async () => {
  const { page, context } = await open(1440, { lifecycle: 'COMPLETED' });
  try {
    await expect(page.getByRole('tab', { name: 'Thông tin', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'Bàn', exact: true })).toBeVisible();
  } finally { await context.close(); }
});
