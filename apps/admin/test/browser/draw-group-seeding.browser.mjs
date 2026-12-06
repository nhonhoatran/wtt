// Group draw switches in the admin wizard: seeding mode, unit separation, the unit outlook warnings, redraw prefill and the unit warning on group cards.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect, useHarness } from './request-foundation-support.mjs';

const harness = useHarness();

const OUTLOOKS = {
  ok: { total: 16, withUnit: 16, floor: 0, crowded: [] },
  crowded: { total: 16, withUnit: 16, floor: 2, crowded: [{ code: 'HN', name: 'Hà Nội', count: 6 }] },
  none: { total: 16, withUnit: 0, floor: 0, crowded: [] },
};

const previewReply = (body, outlook) => ({
  size: null, byeCount: 0, seedCount: 0, qualifierSlots: 0, groupCount: 4, sectionSizes: [4, 4],
  params: {
    kind: 'GROUP', entryCount: 16, seedCount: 0, qualifierCount: null, groupCount: 4, groupSize: 4, advancePerGroup: body.advancePerGroup ?? 2, bestPlacedCount: 0,
    groupSeedingMode: body.groupSeedingMode ?? 'POT_ORDER', separateByUnit: body.separateByUnit ?? false,
  },
  defaults: { seedPercent: 25, groupSize: 4, advancePerGroup: 2, bestPlacedCount: 0 }, existingDraw: null, unitOutlook: OUTLOOKS[outlook],
});

async function open(path, { outlook = 'ok', width = 1440, warnings } = {}) {
  const page = await harness.browser.newPage({ viewport: { width, height: 1000 } });
  const state = { errors: [], previews: [], commits: [] };
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: { data: { id: 'admin', name: 'QA', email: 'qa@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } } } });
    if (url.pathname.endsWith('/draws/preview')) {
      const body = request.postDataJSON();
      state.previews.push(body);
      if (state.failPreview) return route.fulfill({ status: 500, json: { error: { code: 'SERVER_ERROR', message: 'Không tính được xem trước' } } });
      return route.fulfill({ json: { data: previewReply(body, outlook) } });
    }
    if (request.method() === 'POST' && url.pathname.endsWith('/sub-events/s1/draws')) { state.commits.push(request.postDataJSON()); return route.fulfill({ json: { data: {}, ...(warnings && { warnings }) } }); }
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}/test/browser/draw-group-seeding.html?${path}`);
  return { page, state };
}

const CROWDED_TEXT = 'Đơn vị Hà Nội có 6 VĐV, nhiều hơn số bảng: sẽ có bảng có VĐV cùng đơn vị.';
const NO_UNIT_TEXT = 'Chưa VĐV nào có đơn vị, không tách được. Gán đơn vị ở tab Danh sách đăng ký.';

test('the toggles start from the API defaults and send groupSeedingMode and separateByUnit', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=wizard');
  try {
    await expect(page.getByRole('radio', { name: 'Theo nhóm hạt giống (mặc định)' })).toBeChecked();
    await expect(page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' })).not.toBeChecked();
    await expect(page.getByText('Hạt giống cùng bậc (3–4, 5–8…) được bốc ngẫu nhiên vào các bảng của bậc đó.')).toBeVisible();
    await expect(page.getByText('VĐV/cặp cùng đơn vị (Đoàn/CLB) được chia vào các bảng khác nhau khi có thể.')).toBeVisible();
    assert.deepEqual(state.previews[0], { kind: 'GROUP' });
    await page.getByText('Rắn (ITTF): 1→A, 2→B… rồi quay lại', { exact: true }).click();
    await expect.poll(() => state.previews.at(-1)?.groupSeedingMode).toBe('SNAKE');
    await page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' }).click();
    await expect.poll(() => state.previews.at(-1)?.separateByUnit).toBe(true);
    assert.equal(state.previews.at(-1).groupSeedingMode, 'SNAKE');
    await page.getByRole('button', { name: /Tiếp tục$/ }).click();
    await page.getByRole('button', { name: /Tiếp tục$/ }).click();
    await page.getByRole('button', { name: /Bốc thăm$/ }).click();
    await expect.poll(() => state.commits.length).toBe(1);
    assert.equal(state.commits[0].groupSeedingMode, 'SNAKE');
    assert.equal(state.commits[0].separateByUnit, true);
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('the unit alerts appear only while the switch is on: crowded unit, then no unit at all, then nothing when units fit', { timeout: 90_000 }, async () => {
  for (const [outlook, text] of [['crowded', CROWDED_TEXT], ['none', NO_UNIT_TEXT], ['ok', null]]) {
    const { page } = await open('case=wizard', { outlook });
    try {
      await expect(page.getByText(CROWDED_TEXT)).toHaveCount(0);
      await expect(page.getByText(NO_UNIT_TEXT)).toHaveCount(0);
      await page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' }).click();
      if (text) await expect(page.getByText(text)).toBeVisible();
      else await expect(page.getByText(/nhiều hơn số bảng|không tách được/)).toHaveCount(0);
      await page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' }).click();
      await expect(page.getByText(CROWDED_TEXT)).toHaveCount(0);
      await expect(page.getByText(NO_UNIT_TEXT)).toHaveCount(0);
    } finally { await page.close(); }
  }
});

test('redrawing a draft prefills both flags, in the form and in an untouched commit', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=wizard&draft=1');
  try {
    await expect(page.getByRole('radio', { name: 'Rắn (ITTF): 1→A, 2→B… rồi quay lại' })).toBeChecked();
    await expect(page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' })).toBeChecked();
    assert.deepEqual(state.previews[0], { kind: 'GROUP', advancePerGroup: 2, bestPlacedCount: 0, groupCount: 2, groupSeedingMode: 'SNAKE', separateByUnit: true });
    await page.getByRole('button', { name: /Tiếp tục$/ }).click();
    await page.getByRole('button', { name: /Tiếp tục$/ }).click();
    await page.getByRole('button', { name: /Bốc thăm$/ }).click();
    await expect.poll(() => state.commits.length).toBe(1);
    assert.deepEqual(state.commits[0], { kind: 'GROUP', advancePerGroup: 2, bestPlacedCount: 0, groupCount: 2, groupSeedingMode: 'SNAKE', separateByUnit: true });
  } finally { await page.close(); }
});

test('a group card flags members of one unit as "Trùng đơn vị" and club-only members as "Trùng CLB"', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=groups');
  try {
    // Each card shows one tag in its title and one per flagged member.
    await expect(page.getByText('Trùng đơn vị', { exact: true })).toHaveCount(3);
    await expect(page.getByText('Trùng CLB', { exact: true })).toHaveCount(3);
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

for (const [code, text] of [
  ['UNIT_SEPARATION_RELAXED', 'Có bảng còn VĐV cùng đơn vị vì đơn vị có nhiều VĐV hơn số bảng'],
  ['UNIT_SEPARATION_INCOMPLETE', 'Có bảng còn VĐV cùng đơn vị do vị trí hạt giống cố định'],
]) {
  test(`a generate response carrying ${code} shows its toast`, { timeout: 90_000 }, async () => {
    const { page, state } = await open('case=wizard', { warnings: [code] });
    try {
      await page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' }).click();
      await page.getByRole('button', { name: /Tiếp tục$/ }).click();
      await page.getByRole('button', { name: /Tiếp tục$/ }).click();
      await page.getByRole('button', { name: /Bốc thăm$/ }).click();
      await expect.poll(() => state.commits.length).toBe(1);
      await expect(page.getByText(text, { exact: true })).toBeVisible();
    } finally { await page.close(); }
  });
}

test('the outlook alerts are hidden while the preview failed', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=wizard', { outlook: 'crowded' });
  try {
    await page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' }).click();
    await expect(page.getByText(CROWDED_TEXT)).toBeVisible();
    state.failPreview = true;
    await page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' }).click();
    await page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' }).click();
    await expect(page.getByText('Không tính được xem trước')).toBeVisible();
    await expect(page.getByText(CROWDED_TEXT)).toHaveCount(0);
  } finally { await page.close(); }
});
