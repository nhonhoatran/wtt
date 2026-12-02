// W6 officials: umpire per table and session on the "Bàn" board, accounts on /users, chief referee field, sheets, check-in gate. Real routes; Playwright routes stand in for the HTTP server only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assign, dialog, lane, open as openPage } from './officials-assignment-support.mjs';
import { expect, useHarness } from './request-foundation-support.mjs';

const harness = useHarness();
const open = (url, options) => openPage(harness, url, options);

test('ADMIN assigns the table umpire from the card: exact title, role suffix, PUT body, then the card names the umpire', { timeout: 60_000 }, async () => {
  const { page, context, state } = await open('/events/e1');
  try {
    await expect(lane(page).getByText('Chưa phân trọng tài')).toBeVisible();
    await assign(page).click();
    await expect(dialog(page).getByText('Phân trọng tài · T1 · Buổi S1 08:00')).toBeVisible();
    await expect(dialog(page).getByText('Áp dụng cho các trận chưa chốt của bàn này trong buổi, kể cả trận xếp vào sau. Trận đã đổi trọng tài riêng giữ nguyên.')).toBeVisible();
    await dialog(page).getByRole('combobox', { name: 'Trọng tài' }).click();
    await expect(page.locator('.ant-select-item-option', { hasText: 'Tổng Bình · Tổng trọng tài' })).toBeVisible();
    await page.locator('.ant-select-item-option', { hasText: 'Trọng tài An · Trọng tài' }).click();
    await dialog(page).getByRole('button', { name: 'Phân', exact: true }).click();
    await expect(lane(page).getByText('Trọng tài: Trọng tài An')).toBeVisible();
    await expect(page.getByText('Đã phân trọng tài', { exact: true })).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    assert.deepEqual(state.puts, [{ userId: 'u1' }]);
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});

test('a 409 refusal shows its message, marks the field and keeps the modal open', { timeout: 60_000 }, async () => {
  const text = 'Trọng tài An đang làm trọng tài T2 trong buổi này';
  const put = { status: 409, json: { error: { code: 'UMPIRE_ALREADY_AT_TABLE', message: text, fields: { userId: text } } } };
  const { page, context } = await open('/events/e1', { put });
  try {
    await assign(page).click();
    await dialog(page).getByRole('combobox', { name: 'Trọng tài' }).click();
    await page.locator('.ant-select-item-option', { hasText: 'Trọng tài An' }).click();
    await dialog(page).getByRole('button', { name: 'Phân', exact: true }).click();
    await expect(page.locator('.ant-message').getByText(text)).toBeVisible();
    await expect(dialog(page).locator('.ant-form-item-explain-error')).toHaveText(text);
    await expect(dialog(page)).toBeVisible();
    await expect(lane(page).getByText('Chưa phân trọng tài')).toBeVisible();
  } finally { await context.close(); }
});

test('a locked umpire who stays assigned is shown by name, marked "(đã khóa)"', { timeout: 60_000 }, async () => {
  const { page, context, state } = await open('/events/e1');
  try {
    state.umpire = { id: 'gone', name: 'Trọng tài Đã Khóa' };
    await page.reload();
    await assign(page).click();
    await expect(dialog(page).locator('.ant-select-selection-item')).toHaveText('Trọng tài Đã Khóa (đã khóa)');
  } finally { await context.close(); }
});

test('RESULTS_OPERATOR sees the umpire line but no assign button', { timeout: 60_000 }, async () => {
  const { page, context } = await open('/events/e1', { role: 'RESULTS_OPERATOR' });
  try {
    await expect(lane(page).getByText('Chưa phân trọng tài')).toBeVisible();
    await expect(assign(page)).toHaveCount(0);
  } finally { await context.close(); }
});

test('the player console offers "Có mặt" to CHIEF_REFEREE but not to UMPIRE', { timeout: 60_000 }, async () => {
  for (const [role, count] of [['CHIEF_REFEREE', 1], ['UMPIRE', 0]]) {
    const { page, context } = await open('/events/e1/draws?player=p1', { role });
    try {
      await expect(page.locator('.ant-drawer-content').getByRole('heading', { name: 'Nguyễn Văn An' })).toBeVisible();
      await expect(page.locator('.ant-drawer-content').getByText('Chưa điểm danh')).toBeVisible();
      await expect(page.locator('.ant-drawer-content').getByRole('button', { name: 'Có mặt', exact: true })).toHaveCount(count);
    } finally { await context.close(); }
  }
});

test('/users colours the new roles and the create form help follows the chosen role', { timeout: 60_000 }, async () => {
  const { page, context } = await open('/users');
  try {
    await expect(page.locator('.ant-tag-cyan', { hasText: 'Trọng tài' })).toHaveCount(1);
    await expect(page.locator('.ant-tag-geekblue', { hasText: 'Tổng trọng tài' })).toHaveCount(1);
    await page.goto(`${harness.origin}/users/create`);
    await expect(page.getByText('Nhập kết quả: chỉ nhập, chốt và sửa tỷ số; xem giải và vận động viên.')).toBeVisible();
    await page.locator('.ant-form-item', { hasText: 'Vai trò' }).locator('.ant-select-selector').click();
    await page.locator('.ant-select-item-option', { hasText: /^Trọng tài$/ }).click();
    await expect(page.getByText('Trọng tài: nhập và chốt tỷ số các trận được phân; xem giải.')).toBeVisible();
  } finally { await context.close(); }
});

test('the event info tab saves "Tổng trọng tài" trimmed, and sends null when cleared', { timeout: 60_000 }, async () => {
  const { page, context, state } = await open('/events/e1/info');
  try {
    const field = page.getByLabel('Tổng trọng tài');
    await expect(page.getByText('Không bắt buộc. Hiện trên trang công khai.')).toBeVisible();
    await field.fill('  Lê Văn Tổng  ');
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
    await expect.poll(() => state.patches.length).toBe(1);
    assert.equal(state.patches[0].chiefRefereeName, 'Lê Văn Tổng');
    await field.fill('   ');
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
    await expect.poll(() => state.patches.length).toBe(2);
    assert.equal(state.patches[1].chiefRefereeName, null);
  } finally { await context.close(); }
});

test('a printed sheet names the umpire in the Bàn / Giờ list only when one is assigned', { timeout: 60_000 }, async () => {
  const { page, context } = await open('/events/e1/print/match-sheets?sessionId=ss1');
  try {
    await expect(page.locator('dt', { hasText: /^Trọng tài$/ })).toHaveCount(1);
    await expect(page.locator('dd', { hasText: /^Trọng tài An$/ })).toHaveCount(1);
    await expect(page.getByText(/^Chữ ký trọng tài:/)).toHaveCount(2);
  } finally { await context.close(); }
});
