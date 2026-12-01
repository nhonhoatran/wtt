// Fee and payment deadline fields, the settings tab, and a free event that looks as it did before payments.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TAB, WINDOW, dialog, expect, open, pay, reg, row, useHarness } from './registration-payment-inbox-support.mjs';

const harness = useHarness();
const FEE_ERROR = 'Nhập tài khoản nhận tiền ở Cài đặt → Thanh toán trước khi đặt lệ phí';

test('the fee field groups digits, can be cleared and retyped, shows the API error and sends 0 when empty', { timeout: 90_000 }, async () => {
  const { page, context, state } = await open(harness, 1440, '/events/e1/sub-events');
  try {
    await row(page, 'Nội dung MS').getByRole('button', { name: 'Sửa', exact: true }).click();
    const modal = dialog(page, 'Sửa nội dung');
    const fee = modal.getByLabel('Lệ phí', { exact: true });
    const save = modal.getByRole('button', { name: /Lưu$/ });
    await expect(modal.getByText('Mỗi VĐV với nội dung đơn, mỗi cặp với nội dung đôi. Để 0 nếu miễn phí.')).toBeVisible();
    await expect(fee).toHaveValue('150.000');
    await fee.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
    await expect(fee).toHaveValue('');
    await page.keyboard.type('200000');
    await expect(fee).toHaveValue('200.000');
    await save.click();
    await expect(modal.getByText(FEE_ERROR)).toBeVisible();
    assert.equal(state.patches[0].entryFeeVnd, 200000, 'clearing and retyping never multiplies the amount');

    await fee.fill('150000');
    await fee.press('End');
    for (let index = 0; index < 7; index += 1) await page.keyboard.press('Backspace');
    await expect(fee).toHaveValue('');
    await page.keyboard.type('300');
    await expect(fee).toHaveValue('300');
    await save.click();
    await expect.poll(() => state.patches.length).toBe(2);
    assert.equal(state.patches[1].entryFeeVnd, 300);

    await fee.fill('');
    await save.click();
    await expect.poll(() => state.patches.length).toBe(3);
    assert.equal(state.patches[2].entryFeeVnd, 0, 'an empty fee is 0, never null');
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});

test('the deadline field maps the event both ways, defaults to 48 and follows the window switch', { timeout: 90_000 }, async () => {
  const saved = await open(harness, 1440, '/events/e1/info', { event: { registrationWindow: WINDOW, paymentDeadlineHours: 72 } });
  try {
    const hours = saved.page.getByLabel('Hạn chuyển khoản');
    await expect(hours).toHaveValue('72');
    await expect(saved.page.getByText('Tính từ lúc gửi đăng ký; chỉ áp dụng cho nội dung có lệ phí.')).toBeVisible();
    await hours.fill('96');
    await saved.page.getByRole('button', { name: 'Lưu thay đổi' }).click();
    await expect.poll(() => saved.state.patches.length).toBe(1);
    assert.equal(saved.state.patches[0].paymentDeadlineHours, 96);
    assert.deepEqual(saved.state.errors, []);
  } finally { await saved.context.close(); }

  const fresh = await open(harness, 1440, '/events/e1/info', { event: { registrationWindow: WINDOW } });
  try {
    await expect(fresh.page.getByLabel('Hạn chuyển khoản')).toHaveValue('48');
    assert.deepEqual(fresh.state.errors, []);
  } finally { await fresh.context.close(); }

  const off = await open(harness, 1440, '/events/e1/info');
  try {
    await expect(off.page.getByLabel('Hạn chuyển khoản')).toHaveCount(0);
    await off.page.getByRole('switch', { name: 'Đặt thời gian đăng ký trực tuyến', exact: true }).click();
    await expect(off.page.getByLabel('Hạn chuyển khoản')).toHaveValue('48');
    assert.deepEqual(off.state.errors, []);
  } finally { await off.context.close(); }
});

test('the settings page has a Thanh toán tab with the three bank fields (smoke test: the generic page, not an F test)', { timeout: 60_000 }, async () => {
  const { page, context, state } = await open(harness, 1440, '/settings?group=payments');
  try {
    await expect(page.getByRole('tab', { name: 'Thanh toán', exact: true })).toBeVisible();
    for (const label of ['Ngân hàng nhận tiền', 'Số tài khoản nhận tiền', 'Tên chủ tài khoản']) await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});

test('an event without fees shows no payment column, filter or code search', { timeout: 60_000 }, async () => {
  const { page, context, state } = await open(harness, 1440, TAB, { free: true });
  try {
    await expect(row(page, 'Dũng Bốn')).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Thanh toán' })).toHaveCount(0);
    await expect(page.locator('.ant-select').filter({ hasText: 'Thanh toán' })).toHaveCount(0);
    await expect(page.locator('.ant-select').filter({ hasText: 'Chờ duyệt' })).toHaveCount(1);
    await expect(page.getByPlaceholder('Tìm theo mã chuyển khoản')).toHaveCount(0);
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});

test('an applied payment filter keeps its select even when the event has no fees and no row on the page is paid', { timeout: 60_000 }, async () => {
  const refund = reg('r5', 'Em Năm', 'sub-1', 'REJECTED', pay('REFUND_NEEDED', 'KMT4D6E8F'));
  const { page, context, state } = await open(harness, 1440, TAB, { free: true, extraRows: [refund] });
  try {
    await expect(row(page, 'Dũng Bốn')).toBeVisible();
    await expect(page.locator('.ant-select').filter({ hasText: 'Thanh toán' })).toHaveCount(0);
    await page.locator('.ant-select').filter({ hasText: 'Chờ duyệt' }).click();
    await page.getByTitle('Từ chối', { exact: true }).click();
    await expect(row(page, 'Em Năm')).toBeVisible();
    await page.locator('.ant-select').filter({ hasText: 'Thanh toán' }).click();
    await page.getByTitle('Cần hoàn tiền').click();
    await page.locator('.ant-select').filter({ hasText: 'Trạng thái' }).click(); // the refund filter dropped the status
    await page.getByTitle('Chờ duyệt').click();
    await expect.poll(() => state.lists.at(-1).get('filter[status]')).toBe('PENDING');
    assert.equal(state.lists.at(-1).get('filter[payment]'), 'REFUND_NEEDED');
    await expect(page.locator('.ant-select').filter({ hasText: 'Cần hoàn tiền' })).toBeVisible();
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});
