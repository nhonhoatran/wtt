// Payments in the "Đăng ký trực tuyến" inbox: column, gate, confirm / undo / refund, filters, code search, stale rows.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TAB, dialog, expect, open, row, useHarness } from './registration-payment-inbox-support.mjs';

const harness = useHarness();
const DUYET = { name: 'Duyệt', exact: true };

for (const width of [390, 1440]) {
  test(`the Thanh toán column, the approve gate, confirm and undo at ${width}px`, { timeout: 90_000 }, async () => {
    const { page, context, state } = await open(harness, width, TAB);
    try {
      const one = row(page, 'An Một');
      await expect(page.getByRole('columnheader', { name: 'Thanh toán' })).toBeVisible();
      await expect(one.getByText(/^150\.000\s*đ$/)).toBeVisible();
      await expect(one.getByText('KMT7F3K9Q', { exact: true })).toBeVisible();
      await expect(one.getByText('Chờ chuyển khoản', { exact: true })).toBeVisible();
      await expect(one.getByText(/^Hạn /)).toBeVisible();
      await expect(row(page, 'Bình Hai').getByText(/^Hết hạn \d/)).toBeVisible();
      await expect(row(page, 'Bình Hai').getByText('Có ảnh chuyển khoản', { exact: true })).toBeVisible();
      await expect(row(page, 'Dũng Bốn').locator('td').nth(4)).toHaveText('—');
      await expect(one.getByRole('button', DUYET)).toBeDisabled();
      await one.getByRole('button', DUYET).hover({ force: true });
      await expect(page.getByRole('tooltip', { name: 'Chưa xác nhận đã nhận tiền' })).toBeVisible();
      await expect(row(page, 'Cường Ba').getByRole('button', DUYET)).toBeEnabled();
      assert.deepEqual((await one.getByRole('button').allInnerTexts()).filter(Boolean), ['Duyệt', 'Đã nhận tiền', 'Từ chối'], 'danger stays last');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth) <= width, true, 'no page-level horizontal overflow');

      const lists = state.lists.length;
      await one.getByRole('button', { name: 'Đã nhận tiền', exact: true }).click();
      await expect(dialog(page, 'Xác nhận đã nhận 150.000')).toContainText('(mã KMT7F3K9Q)?');
      await dialog(page, 'Xác nhận đã nhận').getByRole('button', { name: 'Đã nhận tiền', exact: true }).click();
      await expect(page.getByText('Đã xác nhận nhận tiền')).toBeVisible();
      assert.deepEqual(state.posts[0], { id: 'r1', action: 'payment/confirm', body: {} });
      await expect.poll(() => state.lists.length).toBeGreaterThan(lists);
      await expect(one.getByRole('button', DUYET)).toBeEnabled();

      await one.getByRole('button', { name: 'Hủy xác nhận', exact: true }).click();
      await expect(dialog(page, 'Hủy xác nhận đã nhận tiền của mã KMT7F3K9Q?')).toBeVisible();
      await expect(dialog(page, 'Đã hết hạn chuyển khoản')).toHaveCount(0);
      await dialog(page, 'Hủy xác nhận đã nhận tiền').getByRole('button', { name: 'Hủy xác nhận', exact: true }).click();
      await expect(page.getByText('Đã hủy xác nhận')).toBeVisible();
      assert.equal(state.posts[1].action, 'payment/unconfirm');

      await row(page, 'Hà Bảy').getByRole('button', { name: 'Hủy xác nhận', exact: true }).click();
      await expect(dialog(page, 'mã KMT5E7F9G')).toContainText('Đã hết hạn chuyển khoản: đăng ký sẽ tự hủy trong vài phút sau khi hủy xác nhận.');
      assert.deepEqual(state.errors, []);
    } finally { await context.close(); }
  });
}

test('the refund filter drops the status, refund rows keep their buttons apart, a PAID reject warns', { timeout: 90_000 }, async () => {
  const { page, context, state } = await open(harness, 1440, TAB);
  try {
    await page.locator('.ant-select').filter({ hasText: 'Thanh toán' }).click();
    await page.getByTitle('Cần hoàn tiền').click();
    await expect(row(page, 'Em Năm')).toBeVisible();
    const last = state.lists.at(-1);
    assert.equal(last.get('filter[payment]'), 'REFUND_NEEDED');
    assert.equal(last.has('filter[status]'), false, 'REFUND_NEEDED rows are decided rows: the default PENDING filter is dropped');
    await expect(row(page, 'Em Năm').getByText('Cần hoàn tiền', { exact: true })).toBeVisible();
    const undo = await row(page, 'Em Năm').getByRole('button', { name: 'Hủy xác nhận', exact: true }).boundingBox();
    const refund = await row(page, 'Em Năm').getByRole('button', { name: 'Đã hoàn tiền', exact: true }).boundingBox();
    assert.ok(refund.x - (undo.x + undo.width) >= 4 || refund.y >= undo.y + undo.height, 'the two money buttons do not touch');
    await row(page, 'Em Năm').getByRole('button', { name: 'Đã hoàn tiền', exact: true }).click();
    await expect(dialog(page, 'Ghi nhận đã hoàn 150.000')).toContainText('(mã KMT4D6E8F)?');
    await dialog(page, 'Ghi nhận đã hoàn').getByRole('button', { name: 'Đã hoàn tiền', exact: true }).click();
    await expect(page.getByText('Đã ghi nhận hoàn tiền')).toBeVisible();
    assert.deepEqual(state.posts[0], { id: 'r5', action: 'payment/refunded', body: {} });
    await page.getByRole('button', { name: /Xóa lọc|Đặt lại/ }).click();
    await row(page, 'Cường Ba').getByRole('button', { name: 'Từ chối', exact: true }).click();
    const alert = dialog(page, 'Từ chối đăng ký').getByRole('alert');
    await expect(alert).toContainText('Đăng ký này đã thanh toán 150.000');
    await expect(alert).toContainText('Từ chối sẽ chuyển sang Cần hoàn tiền.');
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});

test('changing a filter on page 2 asks for page 1', { timeout: 90_000 }, async () => {
  const { page, context, state } = await open(harness, 1440, TAB, { filler: 25 });
  try {
    await page.getByTitle('2', { exact: true }).click();
    await expect.poll(() => state.lists.at(-1).get('page')).toBe('2');
    await page.locator('.ant-select').filter({ hasText: 'Thanh toán' }).click();
    await page.getByTitle('Đã thanh toán').click();
    await expect(row(page, 'Cường Ba')).toBeVisible();
    assert.equal(state.lists.at(-1).get('page'), '1');
    assert.equal(state.lists.at(-1).get('filter[payment]'), 'PAID');
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});

test('removing the filters on page 2 asks for page 1', { timeout: 90_000 }, async () => {
  const { page, context, state } = await open(harness, 1440, TAB, { filler: 25 });
  try {
    await page.getByTitle('2', { exact: true }).click();
    await expect.poll(() => state.lists.at(-1).get('page')).toBe('2');
    await page.getByRole('button', { name: /Xóa lọc|Đặt lại/ }).click();
    await expect.poll(() => state.lists.at(-1).get('page')).toBe('1');
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});

test('a failed payment action or a refused approve refreshes the stale row', { timeout: 90_000 }, async () => {
  const { page, context, state } = await open(harness, 1440, TAB);
  try {
    await expect(row(page, 'An Một')).toBeVisible();
    state.rows.find((r) => r.id === 'r1').payment.state = 'PAID'; // another operator confirmed it: the screen is stale
    state.postStatus = 409;
    const lists = state.lists.length;
    await row(page, 'An Một').getByRole('button', { name: 'Đã nhận tiền', exact: true }).click();
    await dialog(page, 'Xác nhận đã nhận').getByRole('button', { name: 'Đã nhận tiền', exact: true }).click();
    await expect(page.getByText('Yêu cầu đăng ký không còn ở trạng thái chờ duyệt')).toBeVisible();
    await expect.poll(() => state.lists.length).toBeGreaterThan(lists);
    await expect(row(page, 'An Một').getByRole('button', { name: 'Hủy xác nhận', exact: true })).toBeVisible();

    state.postStatus = null;
    state.rows.find((r) => r.id === 'r3').payment.state = 'AWAITING'; // undone elsewhere: Duyệt is still enabled on screen
    await row(page, 'Cường Ba').getByRole('button', DUYET).click();
    const modal = dialog(page, 'Duyệt đăng ký');
    const before = state.lists.length;
    await modal.getByRole('button', { name: /(?:^| )Duyệt$/ }).click();
    await expect(modal.getByText('Chưa xác nhận đã nhận tiền')).toBeVisible();
    await expect.poll(() => state.lists.length).toBeGreaterThan(before);
    await modal.getByRole('button', { name: 'Hủy' }).click();
    await expect(row(page, 'Cường Ba').getByRole('button', DUYET)).toBeDisabled();
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});

test('the modal shows the payment summary; code search finds the content, survives Back, misses cleanly', { timeout: 90_000 }, async () => {
  const { page, context, state } = await open(harness, 1440, TAB);
  try {
    await row(page, 'Bình Hai').getByRole('button', { name: 'Từ chối', exact: true }).click();
    const modal = dialog(page, 'Từ chối đăng ký');
    for (const label of ['Lệ phí', 'Mã chuyển khoản', 'Thanh toán', 'Hạn', 'Ảnh chuyển khoản']) await expect(modal.getByText(label, { exact: true })).toBeVisible();
    await expect(modal.getByText(/^Hết hạn \d/)).toBeVisible();
    await expect(modal.getByRole('img', { name: /KMT2B4C6D/ })).toBeVisible();
    await expect.poll(() => state.receipts).toContain('/admin/registrations/r2/receipt');
    await modal.getByRole('button', { name: 'Hủy' }).click();

    const search = page.getByPlaceholder('Tìm theo mã chuyển khoản');
    await expect(page.getByText(/^Đã nhận MS:/)).toBeVisible();
    assert.ok((await search.boundingBox()).y < (await page.getByText(/^Đã nhận MS:/).boundingBox()).y, 'the search sits above the content line');
    await search.fill('MBVCB 123 chuyen khoan kmt9z8y7x FT26335');
    await search.press('Enter');
    await expect(row(page, 'Giang Sáu')).toBeVisible();
    await expect(page).toHaveURL(/subEvent=sub-2/);
    const query = state.lists.at(-1);
    assert.equal(query.get('filter[code]'), 'KMT9Z8Y7X', 'the canonical code, pulled out of the pasted line');
    assert.equal(query.get('filter[subEventId]'), 'sub-2');
    assert.equal(query.has('filter[status]'), false, 'a found code replaces the default status filter');
    const wide = state.lists.find((q) => q.get('filter[code]') && !q.get('filter[subEventId]'));
    assert.equal(wide.get('filter[code]'), 'KMT9Z8Y7X');
    await page.goBack();
    await expect(row(page, 'An Một')).toBeVisible();
    const afterBack = state.lists.at(-1);
    assert.equal(afterBack.get('filter[subEventId]'), 'sub-1');
    assert.equal(afterBack.has('filter[code]'), false, 'Back never filters another content by the old code');
    await expect(search).toHaveValue('');

    await search.fill('KMT000000');
    await search.press('Enter');
    await expect(page.getByText('Không có đăng ký nào có mã KMT000000.')).toBeVisible();
    await expect(search).toHaveValue('KMT000000');
    await search.fill('KMT0000');
    await expect(page.getByText('Không có đăng ký nào có mã')).toHaveCount(0);
    await search.fill('KMT9Z8Y7X');
    await search.press('Enter');
    await expect(row(page, 'Giang Sáu')).toBeVisible();
    await search.fill('KMT111111');
    await search.press('Enter');
    await expect(page.getByText('Không có đăng ký nào có mã KMT111111.')).toBeVisible();
    await expect(search).toHaveValue('KMT111111');
    await expect(row(page, 'Giang Sáu')).toBeVisible();
    await page.getByTitle(/MS ·/).click();
    await expect(page.getByText('Không có đăng ký nào có mã')).toHaveCount(0);
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});
