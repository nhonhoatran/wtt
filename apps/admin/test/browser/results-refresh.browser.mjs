// Results list: server-decided order, 15 s background refresh, page-aware navigation, lost session. Real /results route; Playwright routes stand in for the HTTP server only.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { artifacts, expect, relogin, useHarness } from './request-foundation-support.mjs';

const harness = useHarness();
const ME = { id: 'admin', name: 'Browser QA', email: 'browser@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } };
const EVENT = (lifecycle) => ({ id: 'e1', name: 'Giải QA', lifecycle, timezone: 'Asia/Ho_Chi_Minh' });
const TABLES = [{ tableId: 't1', code: 'T1', displayName: null, order: 1 }, { tableId: 't2', code: 'T2', displayName: null, order: 2 }];
const side = (id, name) => ({ id, displayName: name, seed: null, players: [{ id: `p-${id}`, fullName: name, club: null }] });
const match = (number) => ({
  id: `m${number}`, matchNo: number, eventId: 'e1', subEventId: 's1', subEventCode: 'MS', subEventName: null, drawKind: 'MAIN', roundCode: 'R16', roundNumber: 1, groupCode: null,
  status: 'SCHEDULED', resultType: null, winnerSide: null, games1: null, games2: null, side1: side(`a${number}`, `Vận động viên A${number}`), side2: side(`b${number}`, `Vận động viên B${number}`),
  ready: true, version: 1, sessionId: 'ss1', tableId: 't1', tableCode: 'T1', tableName: null, orderInSession: number, scheduledAt: '2026-11-30T02:00:00.000Z',
});
const detail = (number) => ({ ...match(number), games: [], format: { name: 'Bo3', bestOf: 3, pointsPerGame: 11, winBy: 2 } });
const lost = { status: 401, json: { error: { code: 'SESSION_IDLE_TIMEOUT', message: 'Session is gone' } } };

/** `lifecycle` ONGOING selects the (past) session by default; `whole` is the session's match count. `reply(n)` may answer the n-th read of the session list (0 = the first) with a response or a promise of one. */
async function open(width, { lifecycle = 'ONGOING', whole = 25, tableId = null, reply = () => null } = {}) {
  const context = await harness.browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 600, hasTouch: width < 600 });
  const page = await context.newPage();
  const state = { lists: [], pageErrors: [], dead: false };
  page.on('pageerror', (error) => state.pageErrors.push(error.message));
  await page.clock.install();
  if (tableId) await page.addInitScript((id) => localStorage.setItem('kamito.admin.results.tableId.e1', id), tableId);
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const endpoint = url.pathname.replace('/api/v1', '');
    if (endpoint === '/auth/me') return route.fulfill(state.dead ? lost : { json: { data: ME } });
    if (endpoint === '/admin/events') return route.fulfill({ json: { data: [EVENT(lifecycle)], total: 1 } });
    if (endpoint === '/admin/events/e1') return route.fulfill({ json: { data: EVENT(lifecycle) } });
    if (endpoint === '/admin/events/e1/sessions') {
      return route.fulfill({ json: { data: [{ id: 'ss1', eventId: 'e1', venueId: null, date: '2026-11-30', code: 'S1', name: null, nameEn: null, startTime: '08:00', endTime: null, startsAt: new Date(Date.now() - 3_600_000).toISOString(), tables: TABLES, matchCount: whole }] } });
    }
    if (endpoint === '/admin/events/e1/matches') {
      const entry = { query: url.searchParams, background: request.headers()['x-kamito-background'] };
      state.lists.push(entry);
      const answer = url.searchParams.has('filter[sessionId]') ? await reply(state.lists.filter((read) => read.query.has('filter[sessionId]')).length - 1) : null;
      if (answer === lost) state.dead = true;
      if (answer) return route.fulfill(answer);
      const sessionList = url.searchParams.has('filter[sessionId]');
      const count = sessionList ? whole : 3;
      return route.fulfill({ json: { data: Array.from({ length: count }, (_, index) => match(index + 1)), total: count, page: 1, pageSize: count, truncated: false } });
    }
    const one = /^\/admin\/matches\/m(\d+)$/.exec(endpoint);
    if (one) return route.fulfill({ json: { data: detail(Number(one[1])) } });
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}/results?event=e1`);
  // Ongoing events switch to their current session once the sessions are known: wait for that whole list, not the first plain one.
  await page.getByText(lifecycle === 'ONGOING' ? `Vận động viên A${Math.min(whole, 20)}` : 'Vận động viên A1', { exact: true }).waitFor();
  return { page, context, state };
}

const sessionReads = (state) => state.lists.filter((read) => read.query.has('filter[sessionId]'));
/** Hides the tab and shows it again: React Query's focus refetch listens to visibilitychange. */
async function refocus(page) {
  await page.evaluate(() => {
    let state = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    for (const next of ['hidden', 'visible']) { state = next; document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); }
  });
}
const updatedText = (page) => page.getByText(/^Cập nhật \d\d:\d\d:\d\d$/).textContent();
const spinning = (page) => page.locator('.ant-spin-spinning').count();

for (const width of [390, 1440]) {
  test(`session list asks for time order, session plus table for turn order at ${width}px`, { timeout: 60_000 }, async () => {
    const byTime = await open(width);
    try {
      assert.equal(sessionReads(byTime.state)[0].query.get('sort'), 'scheduledAt:asc');
      await byTime.page.screenshot({ path: path.join(artifacts, `${width}-results-list.png`), fullPage: true });
    } finally { await byTime.context.close(); }
    const byTurn = await open(width, { tableId: 't1' });
    try {
      assert.equal(sessionReads(byTurn.state)[0].query.get('sort'), 'orderInSession:asc');
      assert.deepEqual(byTurn.state.pageErrors, []);
    } finally { await byTurn.context.close(); }
  });

  test(`an ongoing event refreshes in the background every 15 s without spinning the table at ${width}px`, { timeout: 60_000 }, async () => {
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    const { page, context, state } = await open(width, { reply: (n) => (n === 1 ? held.then(() => null) : null) });
    try {
      assert.equal(sessionReads(state)[0].background, '1');
      const before = await updatedText(page);
      await page.clock.runFor(15_000);
      await expect.poll(() => sessionReads(state).length).toBe(2);
      assert.equal(sessionReads(state)[1].background, '1');
      assert.equal(await spinning(page), 0);
      release();
      await expect.poll(() => updatedText(page)).not.toBe(before);
      assert.equal(await spinning(page), 0);
      assert.deepEqual(state.pageErrors, []);
    } finally { release(); await context.close(); }
  });

  test(`opening row 22 on page 2 of a 25-match session reads Trận 22/25 at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, context, state } = await open(width);
    try {
      await expect(page.getByText('Vận động viên A21', { exact: true })).toBeHidden();
      await page.getByRole('listitem', { name: '2', exact: true }).click();
      await page.getByText('Vận động viên A22', { exact: true }).click();
      await expect(page.getByText(/Trận 22\/25/)).toBeVisible();
      await page.getByRole('button', { name: /Trận sau/ }).click();
      await expect(page.getByText(/Trận 23\/25/)).toBeVisible();
      assert.equal(state.lists.filter((entry) => entry.query.get('page') !== '1').length, 0);
      await page.screenshot({ path: path.join(artifacts, `${width}-results-drawer.png`), fullPage: true });
    } finally { await context.close(); }
  });
}

test('returning to the tab refetches an ongoing list only', { timeout: 60_000 }, async () => {
  const live = await open(1440);
  try {
    const before = sessionReads(live.state).length;
    await refocus(live.page);
    await expect.poll(() => sessionReads(live.state).length).toBeGreaterThan(before);
  } finally { await live.context.close(); }
  const done = await open(1440, { lifecycle: 'COMPLETED' });
  try {
    await done.page.waitForTimeout(500);
    const settled = done.state.lists.length;
    await refocus(done.page);
    await done.page.waitForTimeout(1000);
    assert.equal(done.state.lists.length, settled);
  } finally { await done.context.close(); }
});

test('Trận trước across a page boundary shows the page that holds the row', { timeout: 60_000 }, async () => {
  const { page, context } = await open(1440);
  try {
    await page.getByRole('listitem', { name: '2', exact: true }).click();
    await page.getByText('Vận động viên A21', { exact: true }).click();
    await expect(page.getByText(/Trận 21\/25/)).toBeVisible();
    await page.getByRole('button', { name: /Trận trước/ }).click();
    await expect(page.getByText(/Trận 20\/25/)).toBeVisible();
    await expect(page.locator('.ant-pagination-item-active')).toHaveText('1');
    await expect(page.getByRole('cell', { name: 'Vận động viên A20', exact: true })).toBeVisible();
  } finally { await context.close(); }
});

test('an event that is not ongoing is not polled', { timeout: 60_000 }, async () => {
  const { page, context, state } = await open(1440, { lifecycle: 'COMPLETED' });
  try {
    assert.equal(state.lists[0].query.get('sort'), 'matchNo:asc');
    await page.waitForTimeout(500);
    const settled = state.lists.length;
    await page.clock.runFor(45_000);
    await page.waitForTimeout(500);
    assert.equal(state.lists.length, settled);
  } finally { await context.close(); }
});

test('a polled 401 opens the re-login modal and polling stops', { timeout: 60_000 }, async () => {
  const { page, context, state } = await open(1440, { reply: (n) => (n >= 1 ? lost : null) });
  try {
    await page.clock.runFor(15_000);
    await expect(relogin(page)).toBeVisible();
    const seen = state.lists.length;
    await page.clock.runFor(60_000);
    await page.waitForTimeout(500);
    assert.equal(state.lists.length, seen);
    assert.deepEqual(state.pageErrors, []);
  } finally { await context.close(); }
});
