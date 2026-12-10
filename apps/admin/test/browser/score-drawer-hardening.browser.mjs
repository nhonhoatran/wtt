// Real admin route /results with the score drawer; Playwright routes stand in for the HTTP server only.
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, expect } from './request-foundation-support.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const artifacts = path.join(root, 'test-results/score-drawer-hardening');
const FORMAT = { name: 'BO5', bestOf: 5, pointsPerGame: 11, winBy: 2 };
const EVENT = { id: 'e1', name: 'Giải QA', lifecycle: 'ONGOING', timezone: 'Asia/Ho_Chi_Minh', startDate: '2026-11-30' };
const side = (id, displayName) => ({ id, displayName, players: [] });
const base = { id: 'm1', matchNo: 1, eventId: 'e1', subEventId: 's1', subEventCode: 'MS', subEventName: 'Đơn nam', drawKind: 'MAIN', roundCode: 'R1', roundNumber: 1, groupCode: null, resultType: null, winnerSide: null, games1: null, games2: null, side1: side('a', 'An Nguyễn'), side2: side('b', 'Bình Trần'), ready: true };
const detailOf = (patch) => ({ ...base, status: 'SCHEDULED', version: 3, games: [], format: FORMAT, ...patch });
const game = (number, score1, score2) => ({ number, score1, score2 });
const ME = { id: 'admin', name: 'Browser QA', email: 'browser@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } };
const harness = {};

before(async () => {
  harness.server = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false, watch: null }, clearScreen: false });
  await harness.server.listen();
  harness.origin = `http://127.0.0.1:${harness.server.httpServer.address().port}`;
  harness.browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined, headless: true });
  await mkdir(artifacts, { recursive: true });
});
after(async () => {
  await harness.browser?.close();
  await harness.server?.close();
});

/** `server.detail` is what the API holds; `server.write(action, body)` may change it and returns a route reply (default: 200 with the detail). */
async function open(width, { detail = detailOf({}), role = 'ADMIN', url = '/results?event=e1&match=m1', clock = false, write } = {}) {
  const context = await harness.browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 600, hasTouch: width < 600 });
  const page = await context.newPage();
  const server = { detail, writes: [], reads: 0, errors: [], failGets: 0 };
  page.on('pageerror', (error) => server.errors.push(error.message));
  if (clock) await page.clock.install();
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.replace('/api/v1', '');
    if (endpoint === '/auth/me') return route.fulfill({ json: { data: { ...ME, role } } });
    if (endpoint === '/admin/events' || endpoint === '/admin/events/e1') return route.fulfill({ json: endpoint === '/admin/events' ? { data: [EVENT], total: 1 } : { data: EVENT } });
    if (endpoint === '/admin/events/e1/matches') return route.fulfill({ json: { data: [{ ...server.detail, games: undefined, format: undefined }], total: 1 } });
    if (endpoint === '/admin/matches/m1' && request.method() === 'GET') {
      server.reads += 1;
      if (server.failGets > 0) {
        server.failGets -= 1;
        return route.abort('failed');
      }
      return route.fulfill({ json: { data: server.detail } });
    }
    const action = endpoint.match(/^\/admin\/matches\/m1\/([a-z-]+)$/)?.[1];
    if (action) {
      const body = request.postDataJSON();
      server.writes.push({ action, body, background: request.headers()['x-kamito-background'] });
      const reply = await write?.(action, body, server);
      if (reply === 'HANG') return;
      if (reply === 'ABORT') return route.abort('failed');
      if (reply) return route.fulfill(reply);
      server.detail = { ...server.detail, version: server.detail.version + 1, status: action === 'start' ? 'LIVE' : server.detail.status };
      return route.fulfill({ json: { data: server.detail } });
    }
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}${url}`);
  return { page, context, server };
}

const drawer = (page) => page.locator('.ant-drawer-content');
const cell = (page, index, sideIndex) => page.locator(`[data-cell="${index}-${sideIndex}"]`);
const typeGame = async (page, index, a, b) => {
  await cell(page, index, 0).fill(a);
  await cell(page, index, 1).fill(b);
};
/** Mock API that enforces expectedVersion like the real one. `hold` delays save-progress; `loseFirstSave` commits it but drops the response and the next read. */
const strictWrites = ({ hold = 0, loseFirstSave = false } = {}) => {
  let lose = loseFirstSave;
  return async (action, body, server) => {
    if (action === 'save-progress' && hold) await new Promise((resolve) => setTimeout(resolve, hold));
    if (body.expectedVersion !== server.detail.version) return { status: 409, json: { error: { code: 'MATCH_VERSION_CONFLICT', message: 'conflict' } } };
    const games = (body.games ?? []).map((g, i) => ({ number: i + 1, ...g }));
    const next = action === 'save-progress' ? { status: 'LIVE', games } : { status: 'OFFICIAL', resultType: 'NORMAL', winnerSide: 1, games1: 2, games2: 0, games };
    server.detail = { ...server.detail, ...next, version: server.detail.version + 1 };
    if (lose && action === 'save-progress') {
      lose = false;
      server.failGets = 1;
      return 'ABORT';
    }
    return { json: { data: server.detail } };
  };
};
const BO3 = detailOf({ status: 'LIVE', version: 3, format: { ...FORMAT, bestOf: 3 } });
const conflictAlert = (page) => page.getByText(/Trận vừa được cập nhật bởi người khác|Trận đã đổi trên máy khác/);
const sent = (server, action) => () => server.writes.filter((w) => w.action === action).length;

for (const width of [390, 1440]) {
  describe(`score drawer hardening at ${width}px`, () => {
    it('SCHEDULED bar has one primary button, Bắt đầu', async () => {
      const { page, context, server } = await open(width);
      await expect(drawer(page).getByRole('button', { name: 'Bắt đầu', exact: true })).toBeVisible();
      await expect(drawer(page).locator('.ant-btn-primary')).toHaveCount(1);
      await expect(drawer(page).locator('.ant-btn-primary')).toHaveText('Bắt đầu');
      await expect(drawer(page).getByRole('button', { name: 'Xác nhận kết quả' })).not.toHaveClass(/ant-btn-primary/);
      expect(server.errors).toEqual([]);
      await context.close();
    });

    it('leaving game 1 saves it, which also starts the match', async () => {
      const { page, context, server } = await open(width);
      await typeGame(page, 0, '11', '5');
      await cell(page, 1, 0).click();
      await expect.poll(sent(server, 'save-progress')).toBe(1);
      expect(server.writes[0].body).toEqual({ expectedVersion: 3, games: [{ score1: 11, score2: 5 }] });
      await expect(page.getByText('Đã lưu tạm')).toBeVisible();
      await context.close();
    });

    it('a confirm that times out but landed reads as Đã lưu, not as a failure', async () => {
      const landed = detailOf({ status: 'OFFICIAL', version: 5, resultType: 'NORMAL', winnerSide: 1, games1: 3, games2: 0, games: [game(1, 11, 5), game(2, 11, 6), game(3, 11, 7)] });
      const { page, context, server } = await open(width, { clock: true, detail: detailOf({ status: 'LIVE', version: 4, games: [game(1, 11, 5), game(2, 11, 6), game(3, 11, 7)] }), write: (action, _body, state) => (action === 'confirm' ? ((state.detail = landed), 'HANG') : undefined) });
      await page.getByRole('button', { name: 'Xác nhận kết quả' }).click();
      await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await expect.poll(sent(server, 'confirm')).toBe(1);
      await page.clock.runFor(21_000);
      await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible();
      expect(server.writes.filter((w) => w.action === 'confirm')).toHaveLength(1);
      await context.close();
    });

    it('a reload offers the typed scores back', async () => {
      const { page, context } = await open(width);
      await typeGame(page, 0, '11', '5');
      // The draft is written by an effect after the render: reloading before it lands loses it (a race under load).
      await expect.poll(() => page.evaluate(() => localStorage.getItem('kamito.admin.results.draft.m1'))).toContain('"a":"11"');
      await page.reload();
      const prompt = page.getByRole('dialog').filter({ hasText: 'Khôi phục tỷ số đang nhập?' });
      await expect(prompt).toContainText('Tỷ số đã nhập trên máy này: 11–5.');
      await prompt.getByRole('button', { name: 'Khôi phục' }).click();
      await expect(cell(page, 0, 0)).toHaveValue('11');
      await expect(cell(page, 0, 1)).toHaveValue('5');
      await context.close();
    });

    it('a newer copy on focus: banner over a dirty draft, silent update over a clean one', async () => {
      const other = detailOf({ status: 'LIVE', version: 5, games: [game(1, 11, 3)] });
      const refocus = (page) => page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
      const dirty = await open(width);
      // "1" cannot end a game, so the phone's auto-advance (and its game-done save) does not fire: the draft stays dirty.
      await typeGame(dirty.page, 0, '11', '1');
      dirty.server.detail = other;
      await refocus(dirty.page);
      await expect(dirty.page.getByText('Trận đã đổi trên máy khác')).toBeVisible();
      await expect(cell(dirty.page, 0, 1)).toHaveValue('1');
      await dirty.page.getByRole('button', { name: 'Tải lại' }).click();
      await expect(cell(dirty.page, 0, 1)).toHaveValue('3');
      await expect(dirty.page.getByText('Trận đã đổi trên máy khác')).toHaveCount(0);
      await dirty.context.close();
      const clean = await open(width);
      await expect(cell(clean.page, 0, 0)).toBeVisible();
      clean.server.detail = other;
      await refocus(clean.page);
      await expect(cell(clean.page, 0, 1)).toHaveValue('3');
      await expect(clean.page.getByText('Trận đã đổi trên máy khác')).toHaveCount(0);
      expect(clean.server.writes).toEqual([]);
      await clean.context.close();
    });

    it('Enter while an auto-save runs does not open a confirm that would conflict with it', async () => {
      const { page, context, server } = await open(width, { detail: BO3, write: strictWrites({ hold: 1500 }) });
      await typeGame(page, 0, '11', '5');
      await cell(page, 1, 0).click();
      await expect.poll(sent(server, 'save-progress')).toBe(1);
      await cell(page, 1, 0).fill('11');
      await cell(page, 1, 1).fill('7');
      await cell(page, 1, 1).press('Enter');
      await expect(page.getByText('Đã lưu tạm')).toBeVisible({ timeout: 6000 });
      await expect(page.getByRole('dialog').filter({ hasText: 'Xác nhận kết quả?' })).toHaveCount(0);
      await cell(page, 1, 1).press('Enter');
      await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await expect.poll(() => server.detail.status).toBe('OFFICIAL');
      await expect(conflictAlert(page)).toHaveCount(0);
      await context.close();
    });

    for (const refocus of [true, false]) it(`a saved game whose response was lost does not turn the next write into a conflict (${refocus ? 'after a refocus' : 'resent on the new version'})`, async () => {
      const { page, context, server } = await open(width, { detail: BO3, write: strictWrites({ loseFirstSave: true }) });
      await typeGame(page, 0, '11', '5');
      await cell(page, 1, 0).click();
      await expect(page.getByText(/Kiểm tra mạng/).first()).toBeVisible();
      if (refocus) await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
      await typeGame(page, 1, '11', '7');
      await expect(conflictAlert(page)).toHaveCount(0);
      await cell(page, 1, 1).press('Enter');
      await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await expect.poll(() => server.detail.status).toBe('OFFICIAL');
      expect(server.detail.games).toHaveLength(2);
      await expect(conflictAlert(page)).toHaveCount(0);
      expect(server.writes.map((w) => [w.action, w.body.expectedVersion])).toEqual(refocus ? [['save-progress', 3], ['confirm', 4]] : [['save-progress', 3], ['confirm', 3], ['confirm', 4]]);
      await context.close();
    });

    it('a confirm prompt never overwrites a correction another operator made while it was open', async () => {
      const { page, context, server } = await open(width, { detail: detailOf({ status: 'LIVE', version: 3 }), write: strictWrites() });
      await typeGame(page, 0, '11', '5');
      await cell(page, 1, 0).click();
      await typeGame(page, 1, '11', '7');
      await cell(page, 2, 0).click();
      await typeGame(page, 2, '11', '4');
      await cell(page, 0, 0).click();
      await expect.poll(() => server.detail.games.length).toBe(3);
      await expect(page.getByText('Đã lưu tạm').first()).toBeVisible();
      await page.getByRole('button', { name: 'Xác nhận kết quả' }).click();
      const ok = page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true });
      await ok.waitFor();
      server.detail = { ...server.detail, version: server.detail.version + 1, games: server.detail.games.map((g) => (g.number === 2 ? { ...g, score2: 9 } : g)) };
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
      await expect.poll(() => server.reads).toBeGreaterThan(1);
      await ok.click();
      await expect(conflictAlert(page)).toBeVisible();
      expect(server.detail.status).toBe('LIVE');
      expect(server.detail.games[1].score2).toBe(9);
      await context.close();
    });

    it('a failed abandon shows its error inside the modal and the games it sends', async () => {
      const refuse = { status: 422, json: { error: { code: 'SCORE_INVALID', message: 'Kết quả không hợp lệ', issues: [{ code: 'X', message: 'Ván 2 chưa đủ điểm' }] } } };
      const { page, context } = await open(width, { detail: detailOf({ status: 'LIVE', version: 4, games: [game(1, 11, 5)] }), write: (action) => (action === 'confirm' ? refuse : undefined) });
      await typeGame(page, 1, '7', '3');
      await page.getByRole('button', { name: 'Trận không đấu đủ…' }).click();
      const modal = page.getByRole('dialog').filter({ hasText: 'Không đến / Bỏ cuộc' });
      await modal.getByText('Bỏ cuộc giữa trận').click();
      await expect(modal).toContainText('Sẽ gửi: 11–5, 7–3 (dang dở)');
      await modal.getByText('An Nguyễn').click();
      await modal.getByRole('button', { name: 'Chốt kết quả' }).click();
      await expect(modal.getByText('Kết quả không hợp lệ')).toBeVisible();
      await expect(modal).toBeVisible();
      await context.close();
    });

    it('an operator who cannot reopen is told to ask an admin, with a link to copy', async () => {
      const official = detailOf({ status: 'OFFICIAL', version: 6, resultType: 'NORMAL', winnerSide: 1, games1: 3, games2: 0, games: [game(1, 11, 5), game(2, 11, 6), game(3, 11, 7)] });
      const { page, context } = await open(width, { role: 'RESULTS_OPERATOR', detail: official });
      await page.getByRole('button', { name: 'Sửa tỷ số' }).click();
      const modal = page.getByRole('dialog').filter({ hasText: 'Sửa tỷ số trận #1' });
      await cell(page, 0, 0).last().fill('5');
      await cell(page, 0, 1).last().fill('11');
      await cell(page, 1, 0).last().fill('5');
      await cell(page, 1, 1).last().fill('11');
      await cell(page, 2, 0).last().fill('5');
      await cell(page, 2, 1).last().fill('11');
      await expect(modal.getByText('Báo quản trị viên mở lại trận #1')).toBeVisible();
      await expect(modal).toContainText(`${harness.origin}/results?event=e1&match=m1`);
      await expect(modal.getByText('— dùng Mở lại')).toHaveCount(0);
      await expect(modal.getByRole('button', { name: 'Mở lại' })).toHaveCount(0);
      await expect(modal.getByRole('button', { name: /Sao chép|Copy/ })).toBeVisible();
      await context.close();
    });

    it('opening amend keeps the score cell already being edited when its delayed focus runs', async () => {
      const official = detailOf({ status: 'OFFICIAL', version: 6, resultType: 'NORMAL', winnerSide: 1, games1: 3, games2: 0, games: [game(1, 11, 5), game(2, 11, 6), game(3, 11, 7)] });
      const { page, context, server } = await open(width, { role: 'RESULTS_OPERATOR', detail: official, clock: true });
      try {
        const edit = page.getByRole('button', { name: 'Sửa tỷ số' });
        await edit.waitFor();
        await page.clock.pauseAt(new Date(Date.now() + 10_000));
        await edit.click();
        const modal = page.getByRole('dialog').filter({ hasText: 'Sửa tỷ số trận #1' });
        const score = (index, side) => modal.locator(`[data-cell="${index}-${side}"]`);
        await score(0, 0).fill('5');
        const second = score(0, 1);
        await second.focus();
        await second.evaluate((input) => input.select());
        // A fill focuses/selects before inserting. Let the opening timer run between those steps.
        await page.clock.runFor(80);
        await expect(second).toBeFocused();
        await page.keyboard.insertText('11');
        await expect(score(0, 0)).toHaveValue('5');
        await expect(second).toHaveValue('11');
        for (const index of [1, 2]) {
          await score(index, 0).fill('5');
          await score(index, 1).fill('11');
        }
        await expect(modal.getByText('Báo quản trị viên mở lại trận #1')).toBeVisible();
        await expect(modal).toContainText(`${harness.origin}/results?event=e1&match=m1`);
        await expect(modal.getByText('— dùng Mở lại')).toHaveCount(0);
        await expect(modal.getByRole('button', { name: 'Mở lại' })).toHaveCount(0);
        await expect(modal.getByRole('button', { name: /Sao chép|Copy/ })).toBeVisible();
        expect(server.writes).toEqual([]);
        expect(server.errors).toEqual([]);
      } finally {
        await context.close();
      }
    });
  });
}

for (const width of [390, 1440]) {
  describe(`results row start at ${width}px`, () => {
  it('Bắt đầu on a row starts the match and does not open the drawer', async () => {
    const { page, context, server } = await open(width, { url: '/results?event=e1' });
    await page.getByRole('row').filter({ hasText: 'An Nguyễn' }).getByRole('button', { name: 'Bắt đầu', exact: true }).click();
    await expect.poll(sent(server, 'start')).toBe(1);
    expect(server.writes[0].body).toEqual({ expectedVersion: 3 });
    await expect(page.getByText('Đã bắt đầu trận')).toBeVisible();
    await expect(page.locator('.ant-drawer-open')).toHaveCount(0);
    await context.close();
  });
});
}
