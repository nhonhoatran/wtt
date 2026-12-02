// Partner review inside the approve modal: real React/Ant Design/Refine screens, Playwright routes stand in for the HTTP server only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CANDIDATE, CREATE, DUYET, MIXED, TAB, dialog, expect, mockPartner, open, partnerRow, row, useHarness } from './registration-partner-review-support.mjs';

const harness = useHarness();

for (const width of [390, 1440]) {
  test(`the approve modal widens to the partner review, lists candidates, links one at ${width}px`, { timeout: 90_000 }, async () => {
    const rows = [partnerRow('rp1', 'Lê Một', [CANDIDATE])];
    const { page, context, state } = await open(harness, width, TAB, { extraRows: rows });
    try {
      await mockPartner(page, state, rows);
      const cell = row(page, 'Lê Một');
      await expect(cell.getByText('Đồng đội chưa có hồ sơ', { exact: true })).toBeVisible();
      await expect(cell.getByText(`${MIXED.fullName} (chưa có hồ sơ)`, { exact: true })).toBeVisible();
      await expect(cell.getByText('CLB Mới · 2008', { exact: true })).toBeVisible();
      await row(page, 'Dũng Bốn').getByRole('button', DUYET).click();
      const plain = dialog(page, 'Duyệt đăng ký');
      await expect(plain.getByText('Đồng đội đề xuất', { exact: true })).toHaveCount(0);
      await expect.poll(async () => Math.round((await plain.boundingBox()).width)).toBeGreaterThan(300);
      const plainWidth = Math.round((await plain.boundingBox()).width);
      await plain.getByRole('button', { name: 'Hủy' }).click();
      await expect(plain).toHaveCount(0);

      await cell.getByRole('button', DUYET).click();
      const modal = dialog(page, 'Duyệt đăng ký');
      await expect(modal.getByText('Đồng đội đề xuất', { exact: true })).toBeVisible();
      await expect(modal.getByRole('region')).toHaveCount(0);
      await expect(modal.getByText(`Lê Một / ${MIXED.fullName} (chưa có hồ sơ)`, { exact: true })).toBeVisible();
      await expect(modal.getByText('P0001', { exact: true })).toBeVisible();
      await expect(modal.getByLabel('Họ tên')).toHaveValue(MIXED.fullName);
      await expect(modal.getByLabel('Câu lạc bộ')).toHaveValue(MIXED.club);
      await expect(modal.getByText('Trùng tên và năm sinh', { exact: true })).toBeVisible();
      if (width >= 1000) await expect.poll(async () => Math.round((await modal.boundingBox()).width), { message: 'modal width after the open animation' }).toBeGreaterThan(plainWidth + 100);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth) <= width, true, 'no page-level horizontal overflow');

      await modal.getByLabel(/^Ghi chú gửi người đăng ký/).fill('Hẹn gặp');
      await modal.getByRole('button', { name: 'Liên kết hồ sơ này', exact: true }).click();
      await dialog(page, 'Liên kết với P0001').getByRole('button', { name: 'Liên kết hồ sơ này', exact: true }).click();
      await expect(modal).toHaveCount(0);
      assert.deepEqual(state.partnerPosts, [{ id: 'rp1', body: { note: 'Hẹn gặp', partner: { playerId: 'pl1' } } }]);
      assert.deepEqual(state.errors, []);
    } finally { await context.close(); }
  });
}

test('the flag shows only while a typed partner is pending; a row without one keeps the plain cell', { timeout: 90_000 }, async () => {
  const rows = [partnerRow('rp1', 'Lê Một', [], { proposedPartner: null })];
  const { page, context } = await open(harness, 1440, TAB, { extraRows: rows });
  try {
    await expect(row(page, 'Lê Một')).toBeVisible();
    await expect(row(page, 'Lê Một').getByText('Đồng đội chưa có hồ sơ', { exact: true })).toHaveCount(0);
    await expect(row(page, 'Lê Một').getByText(/chưa có hồ sơ\)/)).toHaveCount(0);
  } finally { await context.close(); }
});

test('create asks "Đã kiểm tra trùng?" when candidates exist, sends partner.create with the edited fields and locks the form while saving', { timeout: 90_000 }, async () => {
  const rows = [partnerRow('rp1', 'Lê Một', [CANDIDATE])];
  const { page, context, state } = await open(harness, 1440, TAB, { extraRows: rows });
  try {
    await mockPartner(page, state, rows);
    state.approveDelay = 1500;
    await row(page, 'Lê Một').getByRole('button', DUYET).click();
    const modal = dialog(page, 'Duyệt đăng ký');
    await expect(modal.getByLabel('Họ tên')).toHaveValue(MIXED.fullName);
    await modal.getByLabel('Câu lạc bộ').fill('CLB BTC sửa');
    await modal.getByRole('button', CREATE).click();
    const ask = dialog(page, 'Đã kiểm tra trùng?');
    await expect(ask).toContainText('Có hồ sơ có thể trùng.');
    assert.equal(state.partnerPosts.length, 0, 'nothing is sent before the confirm');
    await ask.getByRole('button', { name: 'Đã kiểm tra trùng', exact: true }).click();
    await expect(modal.getByLabel('Họ tên')).toBeDisabled();
    await expect(modal).toHaveCount(0);
    assert.deepEqual(state.partnerPosts, [{ id: 'rp1', body: { partner: { create: { ...MIXED, club: 'CLB BTC sửa' } } } }]);
  } finally { await context.close(); }
});

test('with no candidates create goes straight; a cleared name is refused in the form; API field errors land on the fields', { timeout: 90_000 }, async () => {
  const rows = [partnerRow('rp2', 'Phạm Hai', [])];
  const { page, context, state } = await open(harness, 1440, TAB, { extraRows: rows });
  try {
    await mockPartner(page, state, rows);
    state.onApprove = () => ({ status: 422, json: { error: { code: 'VALIDATION_FAILED', message: 'Dữ liệu không hợp lệ', fields: { 'partner.create.fullName': 'Họ tên chứa ký tự không hợp lệ' } } } });
    await row(page, 'Phạm Hai').getByRole('button', DUYET).click();
    const modal = dialog(page, 'Duyệt đăng ký');
    await expect(modal.getByText('Không có hồ sơ nào có thể trùng.')).toBeVisible();
    await modal.getByLabel('Họ tên').fill('');
    await modal.getByRole('button', CREATE).click();
    await expect(modal.getByText('Nhập họ tên')).toBeVisible();
    assert.equal(state.partnerPosts.length, 0);
    await modal.getByLabel('Họ tên').fill(MIXED.fullName);
    await modal.getByRole('button', CREATE).click();
    await expect(modal.getByText('Họ tên chứa ký tự không hợp lệ')).toBeVisible();
    assert.deepEqual(state.partnerPosts, [{ id: 'rp2', body: { partner: { create: MIXED } } }]);
    state.onApprove = undefined;
    // antd leaves "loading" in the button's name while its icon leaves after the refused save: match the trailing text once it settles.
    const retry = modal.getByRole('button', { name: new RegExp(`${CREATE.name}$`) });
    await expect(retry).not.toHaveClass(/ant-btn-loading/);
    await retry.click();
    await expect(modal).toHaveCount(0);
    assert.equal(state.partnerPosts.length, 2);
  } finally { await context.close(); }
});

test('a 409 PARTNER_DECISION_REQUIRED stays as text in the modal and refreshes the table; rejecting needs no partner review', { timeout: 90_000 }, async () => {
  const rows = [partnerRow('rp1', 'Lê Một', [CANDIDATE])];
  const { page, context, state } = await open(harness, 1440, TAB, { extraRows: rows });
  try {
    await mockPartner(page, state, rows);
    state.onApprove = () => ({ status: 409, json: { error: { code: 'PARTNER_DECISION_REQUIRED', message: 'Cần chọn hoặc tạo hồ sơ cho đồng đội trước khi duyệt' } } });
    await row(page, 'Lê Một').getByRole('button', DUYET).click();
    const modal = dialog(page, 'Duyệt đăng ký');
    const lists = state.lists.length;
    await modal.getByRole('button', CREATE).click();
    await dialog(page, 'Đã kiểm tra trùng?').getByRole('button', { name: 'Đã kiểm tra trùng', exact: true }).click();
    await expect(modal.getByText('Cần chọn hoặc tạo hồ sơ cho đồng đội trước khi duyệt')).toBeVisible();
    await expect.poll(() => state.lists.length).toBeGreaterThan(lists);
    await modal.getByRole('button', { name: 'Hủy' }).click();

    await row(page, 'Lê Một').getByRole('button', { name: 'Từ chối', exact: true }).click();
    const reject = dialog(page, 'Từ chối đăng ký');
    await expect(reject).toBeVisible();
    await expect(reject.getByText(`Lê Một / ${MIXED.fullName} (chưa có hồ sơ)`, { exact: true })).toBeVisible();
    await expect(reject.getByText('Đồng đội đề xuất', { exact: true })).toHaveCount(0);
    await expect(reject.getByLabel('Họ tên')).toHaveCount(0);
  } finally { await context.close(); }
});
