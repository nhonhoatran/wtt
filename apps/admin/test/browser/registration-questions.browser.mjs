// Registration questions in the admin: the editor in the event form, answers in the decision modal, the Excel export link.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TAB, WINDOW, dialog, expect, open, reg, row, useHarness } from './registration-payment-inbox-support.mjs';

const harness = useHarness();
const SIZE = { id: 'abcd1234', label: 'Size áo', type: 'CHOICE', required: true, options: ['S', 'M', 'L'] };
const PHONE = { id: 'efgh5678', label: 'Số điện thoại liên hệ', labelEn: 'Contact phone', type: 'PHONE', required: false };
const withAnswers = (id, name, answers) => ({ ...reg(id, name, 'sub-1', 'PENDING', null), answers });

async function chooseQuestionType(page, number, label) {
  const combo = page.getByRole('combobox', { name: `Loại câu hỏi ${number}` });
  await combo.click({ force: true });
  const listboxId = await combo.getAttribute('aria-controls');
  assert.ok(listboxId, 'the question type combobox identifies its own popup');
  const popup = page.locator('.ant-select-dropdown').filter({ has: page.locator(`[id="${listboxId}"]`) });
  await popup.getByTitle(label, { exact: true }).click();
}

test('the editor lists, adds, reorders and removes questions, stops at 10 and saves ids as they are', { timeout: 120_000 }, async () => {
  const { page, context, state } = await open(harness, 1440, '/events/e1/info', { event: { registrationWindow: WINDOW, registrationQuestions: [SIZE, PHONE] } });
  try {
    await expect(page.getByText('Câu hỏi đăng ký', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Câu hỏi 1', { exact: true })).toHaveValue('Size áo');
    await expect(page.getByLabel('Lựa chọn của câu hỏi 1')).toHaveValue('S\nM\nL');
    await expect(page.getByPlaceholder('Mỗi dòng một lựa chọn')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Đưa lên: Size áo' })).toBeDisabled();

    await page.getByRole('button', { name: 'Đưa xuống: Size áo' }).click();
    await expect(page.getByLabel('Câu hỏi 1', { exact: true })).toHaveValue('Số điện thoại liên hệ');

    await page.getByRole('button', { name: 'Thêm câu hỏi' }).click();
    await page.getByLabel('Câu hỏi 3', { exact: true }).fill('Ghi chú thêm');
    await chooseQuestionType(page, 3, 'Đoạn văn');
    await page.getByRole('switch', { name: 'Bắt buộc: câu hỏi 3' }).click();

    await page.getByRole('button', { name: 'Thêm câu hỏi' }).click();
    await page.getByLabel('Câu hỏi 4', { exact: true }).fill('Ăn chay');
    await chooseQuestionType(page, 4, 'Có / Không');

    await page.getByRole('button', { name: 'Thêm câu hỏi' }).click();
    await page.getByLabel('Câu hỏi 5', { exact: true }).fill('Cỡ giày');
    await chooseQuestionType(page, 5, 'Chọn một');
    await page.getByLabel('Lựa chọn của câu hỏi 5').fill('40\n 41 \n\n42');

    await page.getByRole('button', { name: 'Xóa: Ăn chay' }).click();
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
    await expect.poll(() => state.patches.length).toBe(1);
    const sent = state.patches[0].registrationQuestions;
    assert.deepEqual(sent, [
      { id: 'efgh5678', label: 'Số điện thoại liên hệ', labelEn: 'Contact phone', type: 'PHONE', required: false },
      { id: 'abcd1234', label: 'Size áo', type: 'CHOICE', required: true, options: ['S', 'M', 'L'] },
      { label: 'Ghi chú thêm', type: 'PARAGRAPH', required: true },
      { label: 'Cỡ giày', type: 'CHOICE', required: false, options: ['40', '41', '42'] },
    ]);

    for (let n = 5; n <= 10; n += 1) await page.getByRole('button', { name: 'Thêm câu hỏi' }).click();
    await expect(page.getByRole('button', { name: 'Thêm câu hỏi' })).toBeDisabled();
    await expect(page.getByText('Đã đủ 10 câu hỏi.')).toBeVisible();
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});

test('a save leaves the questions alone unless they changed; a new Vietnamese label drops the English one; API errors name the question; switch off keeps them', { timeout: 120_000 }, async () => {
  const { page, context, state } = await open(harness, 1440, '/events/e1/info', { event: { registrationWindow: WINDOW, registrationQuestions: [SIZE, PHONE] } });
  try {
    const save = () => page.getByRole('button', { name: 'Lưu thay đổi' }).click();
    await page.getByLabel('Hạn chuyển khoản').fill('72');
    await save();
    await expect.poll(() => state.patches.length).toBe(1);
    assert.equal('registrationQuestions' in state.patches[0], false, 'an untouched list is not sent');

    await page.getByLabel('Câu hỏi 2', { exact: true }).fill('Điện thoại mới');
    await save();
    await expect.poll(() => state.patches.length).toBe(2);
    assert.deepEqual(state.patches[1].registrationQuestions[1], { id: 'efgh5678', label: 'Điện thoại mới', type: 'PHONE', required: false });

    state.patchFields = { 'registrationQuestions.1.label': 'Quá dài' };
    await save();
    await expect(page.getByText('Câu hỏi 2: Quá dài')).toBeVisible();
    state.patchFields = null;

    await page.getByRole('switch', { name: 'Đặt thời gian đăng ký trực tuyến', exact: true }).click();
    await expect(page.getByText('Câu hỏi đăng ký', { exact: true })).toHaveCount(0);
    await save();
    await expect.poll(() => state.patches.length).toBe(4);
    assert.equal('registrationQuestions' in state.patches[3], false, 'a hidden editor sends nothing');
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});

test('the decision modal shows the answers with their labels, Có / Không for yes-no, and nothing without answers', { timeout: 90_000 }, async () => {
  const answered = withAnswers('r8', 'Khánh Tám', [
    { questionId: 'abcd1234', label: 'Size áo', type: 'CHOICE', value: 'M' },
    { questionId: 'ijkl9012', label: 'Ăn chay', type: 'YES_NO', value: false },
    { questionId: 'mnop3456', label: 'Có xe', type: 'YES_NO', value: true },
  ]);
  const { page, context, state } = await open(harness, 1440, TAB, { free: true, extraRows: [answered] });
  try {
    await row(page, 'Dũng Bốn').getByRole('button', { name: 'Duyệt', exact: true }).click();
    await expect(dialog(page, 'Dũng Bốn')).toBeVisible();
    await expect(dialog(page, 'Dũng Bốn').getByText('Câu trả lời', { exact: true })).toHaveCount(0);
    await dialog(page, 'Dũng Bốn').getByRole('button', { name: 'Hủy', exact: true }).click();

    await row(page, 'Khánh Tám').getByRole('button', { name: 'Duyệt', exact: true }).click();
    const modal = dialog(page, 'Khánh Tám');
    await expect(modal.getByText('Câu trả lời', { exact: true })).toBeVisible();
    await expect(modal.getByRole('row', { name: /Size áo\s*M/ })).toBeVisible();
    await expect(modal.getByRole('row', { name: /Ăn chay\s*Không/ })).toBeVisible();
    await expect(modal.getByRole('row', { name: /Có xe\s*Có$/ })).toBeVisible();
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});

test('"Xuất Excel" sits in the inbox filter row and follows the chosen content', { timeout: 90_000 }, async () => {
  const { page, context, state } = await open(harness, 1440, TAB);
  try {
    const link = page.getByRole('link', { name: 'Xuất Excel' });
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute('href', /\/admin\/exports\/registrations\?eventId=e1&subEventId=sub-1$/);
    await page.locator('.ant-segmented-item').filter({ hasText: 'WS' }).click();
    await expect(link).toHaveAttribute('href', /\/admin\/exports\/registrations\?eventId=e1&subEventId=sub-2$/);
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});
