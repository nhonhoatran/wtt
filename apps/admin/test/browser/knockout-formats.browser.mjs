// Advance 1-4, best-placed seats and the third-place match in the admin: wizard fields, sub-event switch, best-placed card, bracket column.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect, useHarness } from './request-foundation-support.mjs';

const harness = useHarness();
const REFUSAL = 'Số suất hạng 4 tốt nhất phải ít hơn số bảng.';

const previewReply = (body) => {
  const advance = body.advancePerGroup ?? 2;
  const best = body.bestPlacedCount ?? 0;
  const groupCount = advance === 1 ? 2 : 4;
  return {
    size: null, byeCount: 0, seedCount: 0, qualifierSlots: 0, groupCount, sectionSizes: [4, 4],
    params: { kind: 'GROUP', entryCount: 16, seedCount: 0, qualifierCount: null, groupCount, groupSize: 4, advancePerGroup: advance, bestPlacedCount: best },
    defaults: { seedPercent: 25, groupSize: 4, advancePerGroup: 2, bestPlacedCount: 0 }, existingDraw: null,
  };
};

async function open(path, { width = 1440 } = {}) {
  const page = await harness.browser.newPage({ viewport: { width, height: 1000 } });
  const state = { errors: [], previews: [], patches: [], commits: [] };
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: { data: { id: 'admin', name: 'QA', email: 'qa@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } } } });
    if (url.pathname.endsWith('/draws/preview')) {
      const body = request.postDataJSON();
      state.previews.push(body);
      if (body.bestPlacedCount === 3) return route.fulfill({ status: 422, json: { error: { code: 'BEST_PLACED_TOO_MANY', message: REFUSAL } } });
      return route.fulfill({ json: { data: previewReply(body) } });
    }
    if (request.method() === 'POST' && url.pathname.endsWith('/sub-events/s1/draws')) { state.commits.push(request.postDataJSON()); return route.fulfill({ json: { data: {} } }); }
    if (request.method() === 'PATCH') {
      state.patches.push(request.postDataJSON());
      if (state.conflict) return route.fulfill({ status: 409, json: { error: { code: 'SUB_EVENT_HAS_DRAFT_DRAW', message: 'Không đổi được trận tranh hạng Ba khi đã có nhánh chính nháp.', fields: { hasThirdPlaceMatch: 'Đã khóa vì nội dung đã có nhánh chính' } } } });
      return route.fulfill({ json: { data: {} } });
    }
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}/test/browser/knockout-formats.html?${path}`);
  return { page, state };
}

test('the wizard offers advance 3 and 4, a best-placed field that follows the advance, and shows the API refusal', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=wizard');
  try {
    await expect(page.getByLabel('Số suất hạng 3 tốt nhất')).toHaveValue('0');
    await expect(page.getByText('VĐV/cặp đứng thứ 3 có thành tích tốt nhất giữa các bảng được đi tiếp thêm. Để 0 nếu không dùng.')).toBeVisible();
    for (const label of ['Nhất bảng (1)', 'Nhất và nhì bảng (2)', 'Nhất đến hạng 3 (3)', 'Nhất đến hạng 4 (4)']) await expect(page.getByText(label, { exact: true })).toBeVisible();
    await page.getByText('Nhất đến hạng 3 (3)', { exact: true }).click();
    await expect(page.getByLabel('Số suất hạng 4 tốt nhất')).toBeVisible();
    await expect.poll(() => state.previews.at(-1)?.advancePerGroup).toBe(3);
    await page.getByLabel('Số suất hạng 4 tốt nhất').fill('1');
    await expect.poll(() => state.previews.at(-1)?.bestPlacedCount).toBe(1);
    await expect(page.getByLabel('Số suất hạng 4 tốt nhất')).toHaveAttribute('aria-valuemax', '3');
    await expect(page.getByText('1 hạng 4 tốt nhất')).toBeVisible();
    await page.getByLabel('Số suất hạng 4 tốt nhất').fill('3');
    await expect(page.getByText(REFUSAL)).toBeVisible();
    await expect(page.getByRole('button', { name: /Tiếp tục$/ })).toBeDisabled();
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('redrawing a draft starts from its advance, best-placed seats and group count, in the form and in an untouched commit', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=wizard&draft=1');
  try {
    await expect(page.getByLabel('Số suất hạng 4 tốt nhất')).toHaveValue('2');
    await expect(page.getByRole('radio', { name: 'Nhất đến hạng 3 (3)' })).toBeChecked();
    assert.deepEqual(state.previews[0], { kind: 'GROUP', advancePerGroup: 3, bestPlacedCount: 2, groupCount: 4 });
    await page.getByRole('button', { name: /Tiếp tục$/ }).click();
    await page.getByRole('button', { name: /Tiếp tục$/ }).click();
    await page.getByRole('button', { name: /Bốc thăm$/ }).click();
    await expect.poll(() => state.commits.length).toBe(1);
    assert.deepEqual(state.commits[0], { kind: 'GROUP', advancePerGroup: 3, bestPlacedCount: 2, groupCount: 4 });
  } finally { await page.close(); }
});

test('the group wizard warns when the third-place match has too few players to start from', { timeout: 90_000 }, async () => {
  const { page } = await open('case=wizard');
  try {
    await page.getByText('Nhất bảng (1)', { exact: true }).click();
    await page.getByLabel('Số suất nhì bảng tốt nhất').fill('1');
    await expect(page.getByText(/chỉ có 3 người đi tiếp. Cần ít nhất 4 người/)).toBeVisible();
    await page.getByText('Nhất và nhì bảng (2)', { exact: true }).click();
    await expect(page.getByText(/Cần ít nhất 4 người/)).toHaveCount(0);
  } finally { await page.close(); }
});

for (const [draws, editable] of [['none', true], ['group', true], ['main', false]]) {
  test(`the third-place switch is ${editable ? 'editable' : 'locked'} with ${draws} draws`, { timeout: 90_000 }, async () => {
    const { page, state } = await open(`case=modal&draws=${draws}`);
    try {
      const toggle = page.getByRole('switch', { name: 'Có trận tranh hạng Ba' });
      await expect(toggle).toBeChecked();
      if (!editable) {
        await expect(page.getByText('Đã khóa vì nội dung đã có nhánh chính.')).toBeVisible();
        return void (await expect(toggle).toBeDisabled());
      }
      await expect(page.getByText('Khóa khi nội dung đã có nhánh chính.')).toBeVisible();
      await expect(toggle).toBeEnabled();
      await toggle.click();
      await page.getByRole('button', { name: 'Lưu' }).click();
      await expect.poll(() => state.patches.length).toBe(1);
      assert.equal(state.patches[0].hasThirdPlaceMatch, false);
    } finally { await page.close(); }
  });
}

test('a locked-switch conflict on save is also shown as a message and reloads the draws overview', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=modal&draws=none');
  let overviewLoads = 0;
  await page.route('**/api/v1/admin/events/e1/draws', (route) => { overviewLoads += 1; return route.fulfill({ json: { data: [] } }); });
  try {
    state.conflict = true;
    await page.getByRole('switch', { name: 'Có trận tranh hạng Ba' }).click();
    await page.getByRole('button', { name: 'Lưu' }).click();
    await expect(page.locator('.ant-message').getByText('Không đổi được trận tranh hạng Ba khi đã có nhánh chính nháp.')).toBeVisible();
    await expect.poll(() => overviewLoads).toBeGreaterThan(0);
  } finally { await page.close(); }
});

test('the best-placed card is provisional until every group is done, then shows tags, lots and the size note', { timeout: 90_000 }, async () => {
  const { page } = await open('case=groups');
  try {
    const card = page.locator('.ant-card').filter({ hasText: '1 suất đi tiếp' });
    await expect(card.getByText('Hạng 3 tốt nhất', { exact: true })).toBeVisible();
    await expect(card.getByText('Chốt khi mọi bảng đấu xong.')).toBeVisible();
    await expect(card.getByText('Đi tiếp', { exact: true })).toHaveCount(0);
    await expect(card.getByText('Bằng chỉ số, xếp bằng bốc thăm.')).toHaveCount(0);
  } finally { await page.close(); }
  const final = await open('case=groups&final=1&uneven=1');
  try {
    const card = final.page.locator('.ant-card').filter({ hasText: '1 suất đi tiếp' });
    await expect(card.getByRole('columnheader', { name: 'Bảng', exact: true })).toBeVisible();
    await expect(card.getByText('Đi tiếp', { exact: true })).toHaveCount(1);
    await expect(card.getByText('Bốc thăm', { exact: true })).toHaveCount(2);
    await expect(card.getByText('Bằng chỉ số, xếp bằng bốc thăm.')).toBeVisible();
    await expect(card.getByText('Bảng có số VĐV khác nhau được so theo điểm và tỷ lệ trên mỗi trận.')).toBeVisible();
    await expect(card.getByText('Chốt khi mọi bảng đấu xong.')).toHaveCount(0);
  } finally { await final.page.close(); }
});

test('the bracket shows "Tranh hạng Ba" after "Chung kết" with "Thua #n" placeholders', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=bracket');
  try {
    const finalTitle = page.getByText('Chung kết', { exact: true });
    const third = page.getByText('Tranh hạng Ba', { exact: true });
    await expect(third).toBeVisible();
    await expect(page.getByText('Thua #1', { exact: true })).toBeVisible();
    await expect(page.getByText('Thua #2', { exact: true })).toBeVisible();
    assert.ok((await finalTitle.boundingBox()).x < (await third.boundingBox()).x);
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});
