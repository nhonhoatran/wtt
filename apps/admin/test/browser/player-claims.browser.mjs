// Real admin route /player-claims with mocked HTTP; the "no players.create" case uses a fixture because roles cannot express it.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const { chromium, expect } = createRequire(new URL('../../../client/package.json', import.meta.url))('@playwright/test');
const root = fileURLToPath(new URL('../../', import.meta.url));
const artifacts = path.join(root, 'test-results/player-claims');
let server, browser, origin;

const player = (id, code, fullName) => ({ id, code, fullName, publicDisplayName: null, club: 'CLB A', birthYear: 1990, isActive: true, merged: false });
const visitor = (n) => ({ id: `u${n}`, email: `visitor${n}@example.test`, name: `Visitor ${n}` });
const rows = [
  { id: 'c1', kind: 'CLAIM_EXISTING', status: 'PENDING', createdAt: '2026-11-28T03:00:00.000Z', reviewedAt: null, note: null, publicUser: visitor(1), player: player('p1', 'KMT001', 'Nguyễn Văn An'), proposed: null, otherActiveClaims: 1 },
  { id: 'c2', kind: 'NEW_PROFILE', status: 'PENDING', createdAt: '2026-11-28T04:00:00.000Z', reviewedAt: null, note: null, publicUser: visitor(2), player: null, proposed: { fullName: 'Phạm Thu Hà', gender: 'FEMALE', birthYear: 2010, club: 'CLB Z' }, otherActiveClaims: 0 },
  { id: 'c3', kind: 'CLAIM_EXISTING', status: 'APPROVED', createdAt: '2026-11-27T04:00:00.000Z', reviewedAt: '2026-11-27T05:00:00.000Z', note: null, publicUser: visitor(3), player: player('p3', 'KMT003', 'Trần Thị Bình'), proposed: null, otherActiveClaims: 0 },
];
const review = {
  claimId: 'c2',
  proposed: { fullName: 'Phạm Thu Hà', gender: 'FEMALE', birthDate: '2010-05-04', club: 'CLB Z' },
  candidates: [{ id: 'p9', code: 'KMT009', fullName: 'Phạm Thu Hà', publicDisplayName: null, club: 'CLB Y', gender: 'FEMALE', birthYear: 2010, isPublicProfile: false, linkedToAccount: false, match: 'NAME_YEAR' }],
};

before(async () => {
  server = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false, watch: null }, clearScreen: false });
  await server.listen();
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined, headless: true });
  await mkdir(artifacts, { recursive: true });
});
after(async () => { await browser?.close(); await server?.close(); });

/** `replies` maps "METHOD /path-after-/admin/player-claims" to a response factory; writes are recorded in `writes`. */
async function open(width, replies = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, isMobile: width < 600, hasTouch: width < 600 });
  const state = { errors: [], writes: [], listUrls: [] };
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const endpoint = url.pathname;
    if (endpoint === '/api/v1/auth/me') return route.fulfill({ json: { data: { id: 'admin', name: 'Browser QA', email: 'browser@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } } } });
    if (endpoint.startsWith('/api/v1/admin/player-claims')) {
      const sub = endpoint.replace('/api/v1/admin/player-claims', '');
      if (request.method() === 'GET' && sub === '') { state.listUrls.push(decodeURIComponent(url.search)); return route.fulfill({ json: { data: rows, total: rows.length } }); }
      if (request.method() === 'GET' && sub === '/c2/review') return route.fulfill({ json: { data: review } });
      state.writes.push({ path: sub, body: request.postDataJSON() });
      const reply = replies[`${request.method()} ${sub}`];
      return route.fulfill(reply ? reply() : { json: { data: {} } });
    }
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${origin}/player-claims`);
  await page.getByText('Visitor 1').waitFor();
  return { page, state };
}
const rowOf = (page, text) => page.getByRole('row').filter({ hasText: text });
const dialog = (page) => page.getByRole('dialog');

for (const width of [390, 1440]) {
  test(`list shows banner, default PENDING filter, proposed profile without full DOB at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(width);
    try {
      await expect(page.getByText('Xác minh danh tính ngoài ứng dụng trước khi duyệt.')).toBeVisible();
      assert.match(state.listUrls[0], /filter\[status\]=PENDING/);
      const claim = rowOf(page, 'Phạm Thu Hà');
      await expect(claim).toContainText('2010');
      await expect(claim).toContainText('CLB Z');
      await expect(rowOf(page, 'KMT001')).toContainText('Có yêu cầu khác cho VĐV này');
      const text = await page.locator('body').innerText();
      assert.ok(!/04\/05\/2010|2010-05-04/.test(text), 'full date of birth must not be in the list');
      await page.screenshot({ path: path.join(artifacts, `${width}-list.png`), fullPage: true });
      assert.deepEqual(state.errors, []);
    } finally { await page.close(); }
  });

  test(`approve sends the note and shows the delayed-mail warning; reject shows the 409 message at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(width, {
      'POST /c1/approve': () => ({ json: { data: {}, warnings: ['ACCOUNT_NOTICE_DELAYED'] } }),
      'POST /c1/reject': () => ({ status: 409, json: { error: { code: 'CLAIM_NOT_PENDING', message: 'raw' } } }),
    });
    try {
      await rowOf(page, 'KMT001').getByRole('button', { name: 'Duyệt', exact: true }).click();
      await dialog(page).getByRole('textbox').fill('Đã xác minh qua điện thoại');
      // A mouse click is occasionally lost when the modal footer shifts between mousedown and mouseup (mouseup lands on a DIV); retry only while nothing was sent.
      await expect(async () => {
        if (!state.writes.length) await dialog(page).getByRole('button', { name: 'Duyệt', exact: true }).click({ timeout: 2000 });
        await expect.poll(() => state.writes.length, { timeout: 2000 }).toBe(1);
      }).toPass({ timeout: 15_000 });
      await expect(page.getByText('Đã lưu. Email thông báo cho người xem sẽ gửi chậm')).toBeVisible();
      await expect(page.getByText('Đã duyệt yêu cầu liên kết')).toBeVisible();
      assert.deepEqual(state.writes[0], { path: '/c1/approve', body: { note: 'Đã xác minh qua điện thoại' } });
      await expect(dialog(page)).toBeHidden();

      await rowOf(page, 'KMT001').getByRole('button', { name: 'Từ chối', exact: true }).click();
      await dialog(page).getByRole('button', { name: 'Từ chối', exact: true }).click();
      await expect(dialog(page).getByText('Yêu cầu này đã được xử lý.')).toBeVisible();
      assert.deepEqual(state.writes[1], { path: '/c1/reject', body: {} });
      assert.deepEqual(state.errors, []);
    } finally { await page.close(); }
  });

  test(`revoke needs a reason of at least 3 characters at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(width);
    try {
      await rowOf(page, 'KMT003').getByRole('button', { name: 'Gỡ liên kết', exact: true }).click();
      const ok = dialog(page).getByRole('button', { name: 'Gỡ liên kết', exact: true });
      await expect(dialog(page).getByText('Lý do tối thiểu 3 ký tự')).toBeVisible();
      await expect(ok).toBeDisabled();
      await dialog(page).getByRole('textbox').fill('ab');
      await expect(ok).toBeDisabled();
      await dialog(page).getByRole('textbox').fill('Nhầm người');
      await expect(ok).toBeEnabled();
      await ok.click();
      await expect(page.getByText('Đã gỡ liên kết', { exact: true })).toBeVisible();
      assert.deepEqual(state.writes, [{ path: '/c3/revoke', body: { reason: 'Nhầm người' } }]);
    } finally { await page.close(); }
  });

  test(`new-profile review: edited name and DOB go to create-player after the duplicate check at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(width, { 'POST /c2/create-player': () => ({ status: 201, json: { data: { claim: {}, playerId: 'new' } } }) });
    try {
      await rowOf(page, 'Phạm Thu Hà').getByRole('button', { name: 'Xem xét', exact: true }).click();
      const modal = dialog(page);
      await expect(modal.getByLabel('Họ tên')).toHaveValue('Phạm Thu Hà');
      await expect(modal.locator('input[value="04/05/2010"]')).toHaveCount(1);
      await expect(modal.getByText('KMT009')).toBeVisible();
      await modal.getByLabel('Họ tên').fill('  Phạm Thu Hà Mới ');
      const metrics = await page.evaluate(() => {
        const box = document.querySelector('.ant-modal').getBoundingClientRect();
        return { left: box.left, right: box.right, doc: document.documentElement.scrollWidth, view: innerWidth };
      });
      assert.ok(metrics.left >= 0 && metrics.right <= metrics.view && metrics.doc <= metrics.view, JSON.stringify(metrics));
      await page.screenshot({ path: path.join(artifacts, `${width}-review.png`), fullPage: true });
      await modal.getByRole('button', { name: 'Tạo hồ sơ & duyệt' }).click();
      await page.locator('.ant-modal-confirm').getByRole('button', { name: 'Đã kiểm tra trùng' }).click();
      await expect(page.getByText('Đã tạo hồ sơ và duyệt yêu cầu')).toBeVisible();
      assert.deepEqual(state.writes, [{ path: '/c2/create-player', body: { fullName: 'Phạm Thu Hà Mới', gender: 'FEMALE', birthDate: '2010-05-04', club: 'CLB Z' } }]);
      assert.deepEqual(state.errors, []);
    } finally { await page.close(); }
  });

  test(`new-profile review: candidate link sends playerId and ALREADY_LINKED shows its message at ${width}px`, { timeout: 60_000 }, async () => {
    let calls = 0;
    const { page, state } = await open(width, {
      'POST /c2/link': () => (++calls === 1 ? { status: 409, json: { error: { code: 'ALREADY_LINKED', message: 'raw' } } } : { json: { data: {} } }),
    });
    try {
      await rowOf(page, 'Phạm Thu Hà').getByRole('button', { name: 'Xem xét', exact: true }).click();
      const link = async () => {
        await dialog(page).getByRole('button', { name: 'Liên kết hồ sơ này', exact: true }).click();
        await page.locator('.ant-modal-confirm').getByRole('button', { name: 'Liên kết hồ sơ này', exact: true }).click();
      };
      await link();
      await expect(dialog(page).getByText('Tài khoản này đã liên kết hồ sơ đó; hãy từ chối yêu cầu.')).toBeVisible();
      await link();
      await expect(page.getByText('Đã liên kết với hồ sơ có sẵn')).toBeVisible();
      assert.deepEqual(state.writes.map((write) => write.body), [{ playerId: 'p9' }, { playerId: 'p9' }]);
    } finally { await page.close(); }
  });
}

test('without players.create the review modal has no create button but keeps reject', { timeout: 60_000 }, async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', (route) => route.fulfill({ json: { data: review } }));
  try {
    await page.goto(`${origin}/test/browser/player-claims.html`);
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Từ chối', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tạo hồ sơ & duyệt' })).toHaveCount(0);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});
