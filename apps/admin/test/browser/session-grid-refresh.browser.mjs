// Real grid, board and 15 s refresh with a fake clock; mocked HTTP only.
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
  server = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), server: { host: '127.0.0.1', port: 0, strictPort: false }, clearScreen: false });
  await server.listen();
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined, headless: true });
});

after(async () => { await browser?.close(); await server?.close(); });

const match = (patch) => ({
  id: 'm1', matchNo: 1, eventId: 'fixture-event', subEventId: 'se', subEventCode: 'MS', subEventName: null, drawKind: 'MAIN', roundCode: 'R16', roundNumber: 1, groupCode: null,
  status: 'SCHEDULED', resultType: null, winnerSide: null, games1: null, games2: null, side1: null, side2: null, ready: true, version: 1,
  sessionId: 'session-am', tableId: 'table-1', tableCode: 'B1', orderInSession: 1, scheduledAt: null, scheduleVersion: 3, conflicts: [], ...patch,
});
const clash = { kind: 'PLAYER_OVERLAP', withMatchId: 'm2', withMatchNo: 2, playerId: 'p1', playerName: 'Nguyễn An', gapMinutes: 0 };

async function setup() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const state = { rows: [match({})], patches: [], reads: 0, errors: [], patchAnswer: null };
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.clock.install();
  await page.route('**/api/v1/admin/events/fixture-event/matches?*', (route) => {
    state.reads++;
    return route.fulfill({ json: { data: state.rows, total: state.rows.length } });
  });
  await page.route('**/api/v1/admin/matches/*/schedule', (route) => {
    state.patches.push(route.request().postDataJSON());
    return route.fulfill(state.patchAnswer ?? { json: { data: match({ tableId: 'table-2', scheduleVersion: 5 }) } });
  });
  await page.goto(`${origin}/test/browser/session-grid-refresh.html`);
  await expect(page.getByRole('button', { name: /#1 · MS/ })).toBeVisible();
  const refresh = async () => {
    const reads = state.reads;
    await page.clock.runFor(15_500);
    await expect.poll(() => state.reads).toBeGreaterThan(reads);
  };
  return { page, state, refresh };
}

test('a refresh while a match is picked recomputes conflicts and keeps the selection and its fresh version', { timeout: 60_000 }, async () => {
  const { page, state, refresh } = await setup();
  try {
    const pick = page.getByRole('button', { name: /#1 · MS/ });
    await pick.click();
    await expect(pick).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Đang chọn trận #1')).toBeVisible();
    await expect(page.getByRole('note')).toHaveCount(0);

    // Another operator moved match 1 (version 4) and a clashing match 2 appeared in the same session.
    state.rows = [match({ scheduleVersion: 4, conflicts: [clash] }), match({ id: 'm2', matchNo: 2, tableId: 'table-2', orderInSession: 2, scheduleVersion: 1 })];
    await refresh();

    await expect(page.getByRole('note').filter({ hasText: '1 cảnh báo trùng lịch' })).toBeVisible();
    await expect(page.getByRole('button', { name: /#2 · MS/ })).toBeVisible();
    await expect(pick).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Đang chọn trận #1')).toBeVisible();

    await page.getByRole('button', { name: 'Xếp vào đây' }).first().click();
    await expect.poll(() => state.patches.length).toBe(1);
    assert.equal(state.patches[0].expectedScheduleVersion, 4, 'the move carries the version the refreshed grid shows');
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('a picked match that started meanwhile ends the selection with a message', { timeout: 60_000 }, async () => {
  const { page, state, refresh } = await setup();
  try {
    await page.getByRole('button', { name: /#1 · MS/ }).click();
    await expect(page.getByText('Đang chọn trận #1')).toBeVisible();
    state.rows = [match({ status: 'LIVE', scheduleVersion: 4 })];
    await refresh();
    await expect(page.getByText('Trận #1 không còn xếp lịch được nữa, đã bỏ chọn')).toBeVisible();
    await expect(page.getByText('Đang chọn trận #1')).toHaveCount(0);
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('a picked match that left the session ends the selection with a message', { timeout: 60_000 }, async () => {
  const { page, state, refresh } = await setup();
  try {
    await page.getByRole('button', { name: /#1 · MS/ }).click();
    await expect(page.getByText('Đang chọn trận #1')).toBeVisible();
    state.rows = [match({ id: 'm9', matchNo: 9, tableId: 'table-2', orderInSession: 1 })]; // match 1 was moved to another session
    await refresh();
    await expect(page.getByText('Trận #1 không còn trong buổi này, đã bỏ chọn')).toBeVisible();
    await expect(page.getByText('Đang chọn trận #1')).toHaveCount(0);
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('a successful move shows its text, the conflict warning and the API warnings, then re-reads the grid', { timeout: 60_000 }, async () => {
  const { page, state } = await setup();
  try {
    state.patchAnswer = { json: { data: match({ tableId: 'table-2', scheduleVersion: 5, conflicts: [clash] }), warnings: ['PLAYER_BUSY'] } };
    await page.getByRole('button', { name: /#1 · MS/ }).click();
    const reads = state.reads;
    await page.getByRole('button', { name: 'Xếp vào đây' }).first().click();
    await expect(page.getByText('Đã xếp trận #1 vào bàn')).toBeVisible();
    await expect(page.getByText('Trận #1 đang trùng lịch (1 cảnh báo)')).toBeVisible();
    await expect(page.getByText('Có VĐV đang đấu ở bàn khác')).toBeVisible();
    await expect.poll(() => state.reads).toBeGreaterThan(reads);
    await expect(page.getByText('Đang chọn trận #1')).toHaveCount(0);
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('a refused move shows the API message, drops the pick and still re-reads the stale grid', { timeout: 60_000 }, async () => {
  const { page, state } = await setup();
  try {
    state.patchAnswer = { status: 409, json: { error: { code: 'SCHEDULE_VERSION_CONFLICT', message: 'Trận vừa được xếp ở nơi khác' } } };
    await page.getByRole('button', { name: /#1 · MS/ }).click();
    const reads = state.reads;
    await page.getByRole('button', { name: 'Xếp vào đây' }).first().click();
    await expect(page.getByText('Trận vừa được xếp ở nơi khác')).toBeVisible();
    await expect.poll(() => state.reads).toBeGreaterThan(reads);
    await expect(page.getByText('Đang chọn trận #1')).toHaveCount(0);
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});
