// Admin English switch (admin.englishEnabled): account-menu item, language of the frame, dashboard and tournaments list, persistence, switch-off reset, 360px fit.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const { chromium, expect } = createRequire(new URL('../../../client/package.json', import.meta.url))('@playwright/test');
const root = fileURLToPath(new URL('../../', import.meta.url));
const STORAGE_KEY = 'kamito.admin.locale';
const LIVE_EVENT = { id: 'e1', name: 'QA Open', eventType: { name: 'Open', colorHex: null, tier: { name: 'A', colorHex: '#1677ff' } }, startDate: '2026-12-01', endDate: '2026-12-20', venue: null, matches: { total: 0, official: 0 } };
const SUMMARY = { liveEvents: 1, pendingToday: 0, overdueToday: 0, finishedToday: 0, activePlayers: 0, events: [LIVE_EVENT], recentActivityLimit: 0 };
const JOB_HEALTH = { queues: [], worker: { status: 'up', lastBeatAt: null } };
const USER_ROW = { id: 'u1', email: 'u1@example.test', name: 'Người dùng', role: 'RESULTS_OPERATOR', isActive: true, status: 'ACTIVE', mustChangePassword: false, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' };
const harness = {};

before(async () => {
  harness.server = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false, watch: null }, clearScreen: false });
  await harness.server.listen();
  harness.origin = `http://127.0.0.1:${harness.server.httpServer.address().port}`;
  harness.browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined, headless: true });
});
after(async () => { await harness.browser?.close(); await harness.server?.close(); });

/** `flag` is what /auth/me reports; `flag: undefined` leaves the field out (an older API). `stored` is a locale remembered before the page loads. */
async function open(width, { flag, stored, path: start = '/' } = {}) {
  const context = await harness.browser.newContext({ viewport: { width, height: 640 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const me = { id: 'admin', name: 'Browser QA', email: 'qa@example.test', role: 'ADMIN', permissions: ['tournaments.list', 'tournaments.create', 'tournaments.update', 'matches.list', 'rankings.list'], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'Giải QA', en: 'QA Cup' }, logoStyle: 'TEXT' };
  if (flag !== undefined) me.adminEnglishEnabled = flag;
  if (stored) await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, stored]);
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', (route) => {
    const endpoint = new URL(route.request().url()).pathname;
    if (endpoint === '/api/v1/auth/me') return route.fulfill({ json: { data: me } });
    if (endpoint === '/api/v1/admin/job-health') return route.fulfill({ json: { data: JOB_HEALTH } });
    if (endpoint === '/api/v1/admin/users/u1') return route.fulfill({ json: { data: USER_ROW } });
    if (endpoint === '/api/v1/admin/dashboard/summary') return route.fulfill({ json: { data: SUMMARY } });
    if (endpoint === '/api/v1/admin/dashboard/pending-matches') return route.fulfill({ json: { data: [], total: 0, page: 1, pageSize: 20 } });
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}${start}`);
  return { page, context, errors };
}

const accountMenu = (page) => page.getByRole('button', { name: /^(Tài khoản|Account) Browser QA$/ });
const menuItems = async (page) => { await accountMenu(page).click(); return page.locator('.ant-dropdown').getByRole('menuitem'); };
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('switch off: the account menu has exactly its two entries, the page stays Vietnamese', async () => {
  const { page, context, errors } = await open(1440, { flag: false, stored: 'en' });
  try {
    await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY), null, 'a remembered English choice is dropped');
    const items = await menuItems(page);
    await expect(items).toHaveText(['Đổi mật khẩu', 'Đăng xuất']);
    // Same DOM as before the English work: the live-tournaments card title has exactly its two items (text, tag).
    await page.keyboard.press('Escape');
    await expect(page.locator('.ant-card-head-title', { hasText: 'Giải đang diễn ra' }).locator('.ant-space-item')).toHaveCount(2);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('an older API without the field behaves like the switch off', async () => {
  const { page, context } = await open(1440, { flag: undefined });
  try {
    await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible();
    await expect(await menuItems(page)).toHaveText(['Đổi mật khẩu', 'Đăng xuất']);
  } finally { await context.close(); }
});

test('switch on: one extra "English" entry first; choosing it translates the frame, dashboard and tournaments list, and survives a reload', async () => {
  const { page, context, errors } = await open(1440, { flag: true });
  try {
    await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible();
    await expect(await menuItems(page)).toHaveText(['English', 'Đổi mật khẩu', 'Đăng xuất']);
    await expect(page.locator('.ant-dropdown').getByRole('menuitem', { name: 'English' }).locator('[lang="en"]')).toHaveCount(1);
    await page.locator('.ant-dropdown').getByRole('menuitem', { name: 'English' }).click();

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await expect(page.getByText('Administrator')).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Tournaments' }).first()).toBeVisible();
    await expect(page.getByText('Tournament admin')).toBeVisible();
    await expect(page.getByText('Quick actions')).toBeVisible();
    await expect(page.locator('.ant-card-head-title', { hasText: 'Tournaments running' }).locator('.ant-space-item')).toHaveCount(2);
    // Sider labels are not cut by an ellipsis.
    const cut = await page.locator('.ant-menu-title-content').evaluateAll((nodes) => nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.textContent));
    assert.deepEqual(cut, []);
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY), 'en');
    await expect(await menuItems(page)).toHaveText(['Tiếng Việt', 'Change password', 'Sign out']);
    await page.keyboard.press('Escape');

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await page.goto(`${harness.origin}/events`);
    await expect(page.getByRole('heading', { name: 'Tournaments' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add tournament' })).toBeVisible();
    await expect(page.getByPlaceholder('Search by name or slug')).toBeVisible();
    await expect(page.getByRole('tab', { name: /^All/ })).toBeVisible();
    // antd's own text follows the language (empty table: 'No data'), and so does Refine's (edit button tooltip).
    await expect(page.locator('.ant-empty-description', { hasText: 'No data' })).toBeVisible();
    // Refine draws the Refresh button of an edit page from its own dictionary ('Tải lại' in Vietnamese).
    await page.goto(`${harness.origin}/users/u1/edit`);
    await expect(page.getByRole('button', { name: /Refresh$/ })).toBeVisible();
    await page.goto(`${harness.origin}/events`);

    await (await menuItems(page)).first().click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    await expect(page.getByRole('heading', { name: 'Giải đấu' })).toBeVisible();
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY), null);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('switch turned off while English is remembered: next load is Vietnamese and the choice is forgotten', async () => {
  const { page, context } = await open(1440, { flag: false, stored: 'en', path: '/events' });
  try {
    await expect(page.getByRole('heading', { name: 'Giải đấu' })).toBeVisible();
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY), null);
  } finally { await context.close(); }
});

test('the sign-in page follows the remembered choice', async () => {
  const context = await harness.browser.newContext({ viewport: { width: 1440, height: 640 } });
  const page = await context.newPage();
  try {
    await page.addInitScript(([key]) => localStorage.setItem(key, 'en'), [STORAGE_KEY]);
    await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
    await page.route('**/api/v1/**', (route) => route.fulfill({ status: 401, json: { error: { code: 'UNAUTHORIZED', message: 'Sign in' } } }));
    await page.goto(`${harness.origin}/login`);
    await expect(page.getByRole('heading', { name: 'Admin sign in' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  } finally { await context.close(); }
});

for (const locale of ['vi', 'en']) {
  test(`360x640 in ${locale}: header and page do not overflow sideways`, async () => {
    const { page, context } = await open(360, { flag: true, stored: locale === 'en' ? 'en' : undefined });
    try {
      await expect(page.getByRole('heading', { name: locale === 'en' ? 'Overview' : 'Tổng quan' })).toBeVisible();
      assert.equal(await noOverflow(page), true);
      await page.goto(`${harness.origin}/events`);
      await expect(page.getByRole('heading', { name: locale === 'en' ? 'Tournaments' : 'Giải đấu' })).toBeVisible();
      assert.equal(await noOverflow(page), true);
    } finally { await context.close(); }
  });
}
