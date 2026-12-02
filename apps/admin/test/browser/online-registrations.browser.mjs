// Real React/Ant Design/Refine components, mocked HTTP only; no database writes. Browser zone is America/New_York
// while the event sits in Asia/Ho_Chi_Minh, so any browser-zone conversion shows up as a wrong time.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const { chromium, expect } = createRequire(new URL('../../../client/package.json', import.meta.url))('@playwright/test');
const root = fileURLToPath(new URL('../../', import.meta.url));
const artifacts = path.join(root, 'test-results/online-registrations');
let server, browser, origin;

before(async () => {
  server = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false, watch: null }, clearScreen: false });
  await server.listen();
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined, headless: true });
  await mkdir(artifacts, { recursive: true });
});

after(async () => { await browser?.close(); await server?.close(); });

const player = (id, fullName, birthYear) => ({ id, code: `P${id}`, fullName, club: 'CLB A', gender: 'MALE', birthYear });
const registration = (id, drawLocked, names) => ({
  id, status: 'PENDING', createdAt: '2026-11-28T03:00:00Z', reviewedAt: null, note: null, drawLocked, entryId: null,
  flags: [{ code: 'AGE_ABOVE' }, { code: 'CAPACITY' }],
  registrant: { id: 'u1', email: 'khach@example.test', name: 'Khách Một' }, registrantOwns: [], answers: [],
  subEvent: { id: 'sub-1', code: 'MD', name: 'Đôi nam' },
  players: names.map((name, index) => player(`${id}-${index}`, name, 1980 + index)),
});
const subEvent = (id, code, name) => ({
  id, code, name, maxEntries: id === 'sub-1' ? 16 : null,
  discipline: { id: 'd', code: 'MD', name, competitorKind: 'DOUBLES', genderRule: 'MEN' }, category: null,
});

async function setup(width, { role = 'ADMIN', scene }) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, isMobile: width < 600, hasTouch: width < 600, timezoneId: 'America/New_York', locale: 'vi-VN' });
  const state = { lists: [], decisions: [], patches: [], errors: [], patchError: null };
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const endpoint = url.pathname.replace('/api/v1', '');
    if (endpoint === '/auth/me') return route.fulfill({ json: { data: { id: 'a', name: 'QA', email: 'qa@example.test', role, permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } } } });
    if (endpoint === '/admin/events/fixture-event/sub-events') return route.fulfill({ json: { data: [subEvent('sub-1', 'MD', 'Đôi nam'), subEvent('sub-2', 'WD', 'Đôi nữ')] } });
    if (endpoint === '/admin/events/fixture-event/entry-counts') return route.fulfill({ json: { data: [{ subEventId: 'sub-1', confirmed: 5, withdrawn: 0, seeded: 0 }] } });
    if (endpoint === '/admin/events/fixture-event/registration-counts') return route.fulfill({ json: { data: [{ subEventId: 'sub-1', pending: 2 }, { subEventId: 'sub-2', pending: 0 }] } });
    if (endpoint === '/admin/registrations') {
      state.lists.push(url.search);
      return route.fulfill({ json: { data: [registration('reg-1', false, ['Nguyễn Văn An', 'Trần Văn Bình']), registration('reg-2', true, ['Lê Văn Cường', 'Phạm Văn Dũng'])], total: 2 } });
    }
    if (endpoint === '/admin/player-claims') return route.fulfill({ json: { data: [], total: 7 } });
    const decision = endpoint.match(/^\/admin\/registrations\/(reg-\d)\/(approve|reject)$/);
    if (decision) {
      const body = request.postDataJSON();
      state.decisions.push({ id: decision[1], action: decision[2], body });
      if (decision[2] === 'approve' && !body.overrideReason) {
        return route.fulfill({ status: 422, json: { error: { code: 'ENTRY_INELIGIBLE', message: 'Không đủ điều kiện', issues: [{ code: 'AGE_ABOVE', message: 'Quá tuổi quy định của nội dung', overridable: true }] } } });
      }
      return route.fulfill({ json: { data: { id: decision[1] }, warnings: decision[2] === 'approve' ? ['ACCOUNT_NOTICE_DELAYED'] : [] } });
    }
    if (endpoint === '/admin/events/fixture-event' && request.method() === 'PATCH') {
      state.patches.push(request.postDataJSON());
      if (state.patchError) return route.fulfill({ status: 422, json: { error: { code: 'VALIDATION_FAILED', message: 'Dữ liệu không hợp lệ', fields: state.patchError } } });
      return route.fulfill({ json: { data: {} } });
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: `Unexpected fixture request ${endpoint}` } } });
  });
  await page.goto(`${origin}/test/browser/online-registrations.html?scene=${scene}`);
  return { page, state };
}

for (const width of [390, 1440]) {
  test(`tab shows the window in the event zone, locks drawn rows and retries with an override reason at ${width}px`, { timeout: 90_000 }, async () => {
    const { page, state } = await setup(width, { scene: 'tab' });
    try {
      // 2026-12-01T01:00:00Z is 08:00 in Asia/Ho_Chi_Minh; the browser (New York) must not shift it.
      await expect(page.getByText(/^Mở 08:00, Thứ Ba 01\/12\/2026 – Đóng 17:30, Thứ Bảy 05\/12\/2026$/)).toBeVisible();
      await expect(page.getByText('Đã nhận MD: 5/16', { exact: true })).toBeVisible();
      await expect(page.locator('.ant-segmented-item').first()).toContainText('2');
      await expect(page.getByRole('row', { name: /Nguyễn Văn An/ })).toBeVisible();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth) <= width, true, 'no page-level horizontal overflow');
      const query = new URLSearchParams(state.lists.at(-1));
      assert.equal(query.get('filter[status]'), 'PENDING');
      assert.equal(query.get('filter[eventId]'), 'fixture-event');
      assert.equal(query.get('filter[subEventId]'), 'sub-1');

      const locked = page.getByRole('row', { name: /Lê Văn Cường/ });
      await expect(locked.getByRole('button', { name: 'Duyệt', exact: true })).toBeDisabled();
      await expect(locked.getByRole('button', { name: 'Từ chối', exact: true })).toBeEnabled();
      await page.screenshot({ path: path.join(artifacts, `${width}-tab.png`), fullPage: true });

      const row = page.getByRole('row', { name: /Nguyễn Văn An/ });
      await row.getByRole('button', { name: 'Duyệt', exact: true }).click();
      const modal = page.getByRole('dialog');
      await modal.getByLabel(/^Ghi chú gửi người đăng ký/).fill('Hẹn gặp ở giải');
      await modal.getByRole('button', { name: /(?:^| )Duyệt$/ }).click();
      await expect(modal.getByRole('alert').getByText('Quá tuổi quy định của nội dung')).toBeVisible();
      assert.deepEqual(state.decisions[0], { id: 'reg-1', action: 'approve', body: { note: 'Hẹn gặp ở giải' } });

      const override = modal.getByLabel('Lý do ghi đè (nội bộ)');
      await expect(modal.getByText('Lý do tối thiểu 5 ký tự')).toBeVisible();
      const confirm = modal.getByRole('button', { name: /(?:^| )Duyệt với lý do ghi đè$/ });
      await expect(confirm).toBeDisabled();
      await override.fill('abcd');
      await expect(confirm).toBeDisabled();
      await override.fill('BTC đặc cách');
      await expect(confirm).toBeEnabled();
      await page.screenshot({ path: path.join(artifacts, `${width}-override.png`), fullPage: true });
      await confirm.click();
      await expect(modal).not.toBeVisible();
      assert.deepEqual(state.decisions[1], { id: 'reg-1', action: 'approve', body: { note: 'Hẹn gặp ở giải', overrideReason: 'BTC đặc cách' } });
      await expect(page.getByText('Đã lưu. Email thông báo cho người xem sẽ gửi chậm')).toBeVisible();

      await row.getByRole('button', { name: 'Từ chối', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Từ chối', exact: true }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible();
      assert.deepEqual(state.decisions[2], { id: 'reg-1', action: 'reject', body: {} });
      assert.deepEqual(state.errors, []);
    } finally { await page.close(); }
  });

  test(`dashboard card counts both queues and hides without permission at ${width}px`, { timeout: 60_000 }, async () => {
    const shown = await setup(width, { scene: 'card' });
    try {
      await expect(shown.page.getByText('3 đăng ký')).toHaveCount(0);
      await expect(shown.page.getByText('2 đăng ký', { exact: true })).toBeVisible();
      await expect(shown.page.getByText('7 yêu cầu', { exact: true })).toBeVisible();
      await expect(shown.page.getByRole('link', { name: 'Liên kết VĐV chờ duyệt' })).toHaveAttribute('href', '/player-claims');
      await shown.page.screenshot({ path: path.join(artifacts, `${width}-card.png`), fullPage: true });
      assert.deepEqual(shown.state.errors, []);
    } finally { await shown.page.close(); }

    const hidden = await setup(width, { scene: 'card', role: 'RESULTS_OPERATOR' });
    try {
      await hidden.page.waitForResponse((res) => res.url().endsWith('/auth/me'));
      await expect(hidden.page.getByText('Yêu cầu trực tuyến')).toHaveCount(0);
      assert.equal(hidden.state.lists.length, 0, 'a role without the permission must not even ask for the counts');
    } finally { await hidden.page.close(); }
  });

  test(`window field sends the typed wall clock, names the event zone and reports errors at ${width}px`, { timeout: 90_000 }, async () => {
    const { page, state } = await setup(width, { scene: 'form' });
    try {
      const toggle = page.getByRole('switch', { name: 'Đặt thời gian đăng ký trực tuyến', exact: true });
      await expect(page.getByText('Giờ theo múi giờ của giải: Asia/Ho_Chi_Minh', { exact: true })).toBeVisible();
      await page.getByLabel('Múi giờ', { exact: true }).fill('Asia/Bangkok');
      await expect(page.getByText('Giờ theo múi giờ của giải: Asia/Bangkok', { exact: true })).toBeVisible();
      await page.getByLabel('Múi giờ', { exact: true }).fill('Asia/Ho_Chi_Minh');

      await page.getByRole('button', { name: 'Lưu', exact: true }).click();
      await expect.poll(() => state.patches.length).toBe(1);
      assert.equal(state.patches[0].registrationWindow, null, 'toggle off clears the window');

      await toggle.click();
      const pick = async (label, text) => {
        const input = page.getByLabel(label, { exact: true });
        await input.fill(text);
        await input.press('Tab');
      };
      await pick('Mở – ngày', '01/12/2026');
      await pick('Mở – giờ', '08:00');
      await pick('Đóng – ngày', '01/12/2026');
      await pick('Đóng – giờ', '07:59');
      await page.getByRole('button', { name: 'Lưu', exact: true }).click();
      await expect(page.getByText('Giờ đóng phải sau giờ mở')).toBeVisible();
      assert.equal(state.patches.length, 1, 'closing before opening is stopped before the request');
      await page.screenshot({ path: path.join(artifacts, `${width}-window-error.png`), fullPage: true });

      await pick('Đóng – ngày', '05/12/2026');
      await pick('Đóng – giờ', '17:30');
      await page.getByRole('button', { name: 'Lưu', exact: true }).click();
      await expect.poll(() => state.patches.length).toBe(2);
      assert.deepEqual(state.patches[1].registrationWindow, { opensDate: '2026-12-01', opensTime: '08:00', closesDate: '2026-12-05', closesTime: '17:30' });
      for (const key of ['registrationWindowEnabled', 'opensDate', 'opensTime', 'closesDate', 'closesTime']) assert.equal(key in state.patches[1], false, `${key} is form-only`);

      state.patchError = { 'registrationWindow.closesTime': 'Giờ đóng phải sau giờ mở (múi giờ của giải)' };
      await page.getByRole('button', { name: 'Lưu', exact: true }).click();
      await expect(page.getByText('Giờ đóng phải sau giờ mở (múi giờ của giải)')).toBeVisible();
      state.patchError = { closesTime: 'Giờ đóng không hợp lệ từ máy chủ' };
      await page.getByRole('button', { name: 'Lưu', exact: true }).click();
      await expect(page.getByText('Giờ đóng không hợp lệ từ máy chủ')).toBeVisible();
      assert.deepEqual(state.errors, []);
    } finally { await page.close(); }
  });
}
