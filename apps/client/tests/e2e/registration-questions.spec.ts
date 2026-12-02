import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, type ContentWorld } from './support/content-fixture';
import { signInThroughForm, test, type OnlineRegistrationWorld } from './support/online-registration-world';

const SIZE = { id: 'size0001', label: 'Size áo', labelEn: 'Shirt size', type: 'CHOICE', required: true, options: ['S', 'M', 'L'] };
const PHONE = { id: 'phone001', label: 'Số điện thoại liên hệ', labelEn: null, type: 'PHONE', required: false };
const NOTE = { id: 'note0001', label: 'Ghi chú cho BTC', labelEn: null, type: 'PARAGRAPH', required: false };
const AGREE = { id: 'agree001', label: 'Tôi đồng ý nội quy giải', labelEn: null, type: 'YES_NO', required: true };
const QUESTIONS = [SIZE, PHONE, NOTE, AGREE];
const EXTRA = { id: 'newq0001', label: 'Mã nhân viên', labelEn: null, type: 'TEXT', required: true };

const card = (page: Page, text: string) => page.getByRole('article').filter({ hasText: text });
const submit = (page: Page) => page.getByRole('button', { name: 'Gửi đăng ký', exact: true });
const size = (page: Page) => page.getByLabel('Size áo', { exact: true });
const agree = (page: Page) => page.getByLabel('Tôi đồng ý nội quy giải');

async function setQuestions(reg: OnlineRegistrationWorld, cms: ContentWorld, questions: object[]) {
  await cms.db.event.update({ where: { id: reg.eventId }, data: { registrationQuestions: questions } });
}

async function openForm(page: Page, reg: OnlineRegistrationWorld, visitor: { id: string; email: string }, own: 'single' | 'locker', code: 'MS' | 'MD') {
  await reg.grantPlayer(visitor.id, own);
  await signInThroughForm(page, visitor.email);
  await expect(page).toHaveURL(/\/vi\/account$/);
  await page.goto(`/vi/account/register/${reg.slug}`);
  await page.getByLabel('Nội dung thi đấu').selectOption(reg.subEvents[code].id);
}

test.describe('registration questions (real API and database)', () => {
  test.beforeEach(async ({ reg, cms }) => { await setQuestions(reg, cms, QUESTIONS); });
  // The world is shared by the worker's other specs: give the questions, claims and registrations back.
  test.afterEach(async ({ reg, cms, visitor }) => {
    await setQuestions(reg, cms, []);
    await cms.db.registration.deleteMany({ where: { registrantId: visitor.id } });
    await reg.dropClaims(visitor.id);
  });

  test('the form shows the questions in order, optional ones marked; the gate waits for the required answers; a bad phone is named; axe clean', async ({ page, reg, visitor }, testInfo) => {
    await openForm(page, reg, visitor, 'single', 'MS');
    const labels = ['Size áo', 'Số điện thoại liên hệ (không bắt buộc)', 'Ghi chú cho BTC (không bắt buộc)', 'Tôi đồng ý nội quy giải'];
    const tops: number[] = [];
    for (const label of labels) tops.push((await page.getByLabel(label, { exact: true }).boundingBox())?.y ?? -1);
    expect(tops.every((top, index) => top > (tops[index - 1] ?? 0))).toBe(true);
    await expect(page.getByLabel('Số điện thoại liên hệ (không bắt buộc)')).toHaveAttribute('type', 'tel');

    await expect(submit(page)).toBeDisabled();
    await size(page).selectOption('M');
    await expect(submit(page)).toBeDisabled();
    await agree(page).check();
    await expect(submit(page)).toBeEnabled();

    await page.getByLabel(/^Số điện thoại liên hệ/).fill('12345');
    await expect(page.getByText('Nhập số điện thoại hợp lệ, ví dụ 0912345678.')).toBeVisible();
    await expect(submit(page)).toBeDisabled();
    await page.getByLabel(/^Số điện thoại liên hệ/).fill('0912 345 678');
    await expect(submit(page)).toBeEnabled();

    if (testInfo.project.name === 'mobile') expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'register page overflows 390px').toBe(true);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
  });

  test('submit stores the answers; the card lists them in vi and (with the English label) in en', async ({ page, reg, visitor, cms }) => {
    await openForm(page, reg, visitor, 'single', 'MS');
    await size(page).selectOption('M');
    await page.getByLabel(/^Số điện thoại liên hệ/).fill('0912 345 678');
    await page.getByLabel(/^Ghi chú cho BTC/).fill('Đến muộn 15 phút');
    await agree(page).check();
    await submit(page).click();
    await expect(page).toHaveURL(/\/vi\/account\?registered=1/);

    const row = await cms.db.registration.findFirstOrThrow({ where: { registrantId: visitor.id } });
    expect(row.answers).toEqual([
      { questionId: 'size0001', label: 'Size áo', labelEn: 'Shirt size', type: 'CHOICE', value: 'M' },
      { questionId: 'phone001', label: 'Số điện thoại liên hệ', type: 'PHONE', value: '0912345678' },
      { questionId: 'note0001', label: 'Ghi chú cho BTC', type: 'PARAGRAPH', value: 'Đến muộn 15 phút' },
      { questionId: 'agree001', label: 'Tôi đồng ý nội quy giải', type: 'YES_NO', value: true },
    ]);
    const registration = card(page, reg.eventName);
    await expect(registration.getByText('Câu trả lời', { exact: true })).toBeVisible();
    await expect(registration.locator('dt')).toHaveText(['Size áo', 'Số điện thoại liên hệ', 'Ghi chú cho BTC', 'Tôi đồng ý nội quy giải']);
    await expect(registration.locator('dd')).toHaveText(['M', '0912345678', 'Đến muộn 15 phút', 'Có']);

    await page.goto('/en/account');
    await expect(card(page, reg.eventName).locator('dt').first()).toHaveText('Shirt size');
    await expect(card(page, reg.eventName).getByText('Answers', { exact: true })).toBeVisible();
  });

  test('a refusal that names a shown question appears under it and clears on edit', async ({ page, reg, visitor, cms }) => {
    await openForm(page, reg, visitor, 'single', 'MS');
    await size(page).selectOption('L');
    await agree(page).check();
    await setQuestions(reg, cms, [{ ...SIZE, options: ['S', 'M'] }, PHONE, NOTE, AGREE]);
    await submit(page).click();
    await expect(page.getByText('Câu trả lời chưa hợp lệ.')).toBeVisible();
    await expect(page).toHaveURL(/\/vi\/account\/register\//);
    await size(page).selectOption('M');
    await expect(page.getByText('Câu trả lời chưa hợp lệ.')).toHaveCount(0);
    await submit(page).click();
    await expect(page).toHaveURL(/\/vi\/account\?registered=1/);
  });

  test('a refusal that names a question the form does not show refetches the context once and shows it', async ({ page, reg, visitor, cms }) => {
    await openForm(page, reg, visitor, 'single', 'MS');
    await size(page).selectOption('L');
    await agree(page).check();
    await expect(page.getByLabel('Mã nhân viên')).toHaveCount(0);
    await setQuestions(reg, cms, [...QUESTIONS, EXTRA]);
    await submit(page).click();
    const added = page.getByLabel('Mã nhân viên', { exact: true });
    await expect(added).toBeVisible();
    await expect(page.getByText('Hãy trả lời câu hỏi này.')).toBeVisible();
    await expect(size(page)).toHaveValue('L');
    await expect(submit(page)).toBeDisabled();
    await added.fill('NV-007');
    await submit(page).click();
    await expect(page).toHaveURL(/\/vi\/account\?registered=1/);
  });

  test('an optional yes/no made required meanwhile shows its refusal under the tick, then the form shows it as required', async ({ page, reg, visitor, cms }) => {
    await setQuestions(reg, cms, [SIZE, { ...AGREE, required: false }]);
    await openForm(page, reg, visitor, 'single', 'MS');
    await size(page).selectOption('M');
    await expect(page.getByLabel('Tôi đồng ý nội quy giải (không bắt buộc)')).not.toBeChecked();
    await setQuestions(reg, cms, [SIZE, AGREE]);
    await expect(submit(page)).toBeEnabled();
    await submit(page).click();
    const tick = agree(page);
    await expect(page.getByText('Hãy trả lời câu hỏi này.')).toBeVisible();
    await expect(tick).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('Tôi đồng ý nội quy giải', { exact: true })).toBeVisible();
    await expect(page.getByText('(không bắt buộc)')).toHaveCount(0);
    await tick.check();
    await expect(page.getByText('Hãy trả lời câu hỏi này.')).toHaveCount(0);
    await submit(page).click();
    await expect(page).toHaveURL(/\/vi\/account\?registered=1/);
  });

  test('the partner of a doubles registration sees the card without the answers', async ({ page, reg, visitor, cms, context }) => {
    const mate = await reg.visitor('mate');
    try {
      await openForm(page, reg, visitor, 'locker', 'MD');
      await page.getByLabel('Tìm đồng đội theo tên').fill(reg.players.mate.publicName);
      await page.getByRole('button', { name: 'Tìm', exact: true }).click();
      await page.getByRole('button', { name: /^Chọn đồng đội/ }).click();
      await size(page).selectOption('M');
      await agree(page).check();
      await submit(page).click();
      await expect(page).toHaveURL(/\/vi\/account\?registered=1/);
      await expect(card(page, reg.players.locker.publicName).locator('dd').first()).toHaveText('M');

      await reg.grantPlayer(mate.id, 'mate');
      await context.clearCookies();
      await signInThroughForm(page, mate.email);
      await expect(page).toHaveURL(/\/vi\/account$/);
      const registration = card(page, reg.players.locker.publicName);
      await expect(registration).toContainText('Do người khác đăng ký');
      await expect(registration.locator('dl')).toHaveCount(0);
      await expect(registration).not.toContainText('Size áo');
    } finally {
      await reg.dropClaims(mate.id);
      await cms.db.registration.deleteMany({ where: { registrantId: visitor.id } });
    }
  });
});
