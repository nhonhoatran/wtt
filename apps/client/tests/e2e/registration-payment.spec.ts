import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect } from './support/content-fixture';
import { attachNoisePhoto, trackPostedFiles } from './support/receipt-photo-helpers';
import { BANK, registerSingles, signInToAccount, test, type RegistrationPaymentWorld } from './support/registration-payment-world';
// A real 1x1 PNG: the browser decodes and re-encodes it, so the upload goes through the same canvas path as a photo.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const card = (page: Page, text: string) => page.getByRole('article').filter({ hasText: text });
const FEE = '150.000 đ'; const FILE_LABEL = 'Ảnh chuyển khoản (không bắt buộc)';
const NO_QR = { name: 'Mã QR chuyển khoản' };

/** The first dialog's message; the dialog is dismissed so nothing is cancelled. */
async function confirmTextOf(page: Page, pay: RegistrationPaymentWorld): Promise<string[]> {
  const messages: string[] = [];
  page.once('dialog', (dialog) => { messages.push(dialog.message()); void dialog.dismiss(); });
  await card(page, pay.reg.eventName).getByRole('button', { name: 'Hủy đăng ký' }).click();
  await expect.poll(() => messages.length).toBe(1);
  return messages;
}

test.describe('registration payment card (real API, DB and private storage)', () => {
  test('register: pay flash, then the card shows amount, deadline, bank details, code and QR', async ({ page, pay, visitor }, testInfo) => {
    const id = await registerSingles(page, pay, visitor.email);
    const row = await pay.row(id);
    await expect(page).toHaveURL(/\/vi\/account\?registered=1&pay=1$/);
    await expect(page.getByRole('status').filter({ hasText: 'Hãy chuyển khoản lệ phí theo hướng dẫn trong thẻ đăng ký bên dưới.' })).toBeVisible();

    const registration = card(page, pay.reg.eventName);
    await expect(registration).toContainText('Chờ chuyển khoản');
    await expect(registration).toContainText(`Lệ phí: ${FEE}`);
    await expect(registration).toContainText('Chuyển khoản trước');
    for (const text of ['Ngân hàng', BANK.bankName, 'Số tài khoản', BANK.accountNumber, 'Chủ tài khoản', BANK.accountName, 'Nội dung chuyển khoản', row.paymentCode!]) {
      await expect(registration).toContainText(text);
    }
    await expect(registration.getByRole('img', NO_QR)).toBeVisible();
    await expect(registration.getByRole('button', { name: /^Sao chép/ })).toHaveCount(2);
    const hint = registration.getByText('Chụp màn hình mã QR rồi mở trong ứng dụng ngân hàng.');
    if (testInfo.project.name === 'mobile') {
      await expect(hint).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'account overflows 390px').toBe(true);
    } else {
      await expect(hint).toBeHidden();
    }
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(results.violations.map(({ id: rule, nodes }) => ({ rule, targets: nodes.map((node) => node.target) }))).toEqual([]);
  });

  test('copy: the account number and the code reach the clipboard and "Đã sao chép" is visible text', async ({ page, context, pay, visitor }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const id = await registerSingles(page, pay, visitor.email);
    const registration = card(page, pay.reg.eventName);
    await registration.getByRole('button', { name: /^Sao chép *: Số tài khoản/ }).click();
    const copied = registration.getByRole('status').filter({ hasText: 'Đã sao chép' });
    await expect(copied).toBeVisible();
    await expect(copied).not.toHaveClass(/visually-hidden/);
    const box = await copied.boundingBox();
    expect(box?.width ?? 0, 'the confirmation must take real room, not a 1x1 clip').toBeGreaterThan(40);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(BANK.accountNumber);
    await registration.getByRole('button', { name: /^Sao chép *: Nội dung chuyển khoản/ }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe((await pay.row(id)).paymentCode);
  });

  test('copy: without the clipboard API the selection fallback works; when both fail an alert shows', async ({ page, pay, visitor }) => {
    await registerSingles(page, pay, visitor.email);
    const registration = card(page, pay.reg.eventName);
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }));
    await registration.getByRole('button', { name: /^Sao chép *: Số tài khoản/ }).click();
    await expect(registration.getByRole('status').filter({ hasText: 'Đã sao chép' })).toBeVisible();
    await page.evaluate(() => { document.execCommand = () => false; });
    await registration.getByRole('button', { name: /^Sao chép *: Nội dung chuyển khoản/ }).click();
    await expect(registration.getByRole('alert')).toHaveText('Không sao chép được. Hãy sao chép thủ công.');
  });

  test('the form shows the fee for a paid sub-event and nothing for a free one', async ({ page, pay, visitor }) => {
    await signInToAccount(page, visitor.email);
    await page.goto(`/vi/account/register/${pay.reg.slug}`);
    const line = page.getByRole('status').filter({ hasText: 'Lệ phí' });
    await expect(line).toHaveCount(0);
    await page.getByLabel('Nội dung thi đấu').selectOption(pay.reg.subEvents.MS.id);
    await expect(line).toHaveText(`Lệ phí: ${FEE} / VĐV · chuyển khoản trong 48 giờ`);
    await page.getByLabel('Nội dung thi đấu').selectOption(pay.reg.subEvents.MD.id);
    await expect(line).toHaveCount(0);
    await pay.setDoublesFee(300_000);
    try {
      await page.reload();
      await page.getByLabel('Nội dung thi đấu').selectOption(pay.reg.subEvents.MD.id);
      await expect(line).toHaveText('Lệ phí: 300.000 đ / cặp · chuyển khoản trong 48 giờ');
    } finally {
      await pay.setDoublesFee(0);
    }
  });

  test('receipt: a small image is sent and recorded, and the form is ready for the next one', async ({ page, pay, visitor }) => {
    const id = await registerSingles(page, pay, visitor.email);
    const registration = card(page, pay.reg.eventName);
    await expect(registration.getByText('Chỉ BTC xem ảnh này. Gửi ảnh trước hạn để giữ đăng ký trong lúc BTC đối chiếu.')).toBeVisible();
    const send = registration.getByRole('button', { name: 'Gửi ảnh', exact: true });
    await expect(send).toBeDisabled();
    await registration.getByLabel(FILE_LABEL).setInputFiles({ name: 'ck.png', mimeType: 'image/png', buffer: PNG });
    await send.click();
    await expect(registration).toContainText('Đã gửi ảnh lúc');
    expect((await pay.row(id)).receiptUploadedAt).not.toBeNull();
    await expect(send).toBeDisabled();
  });

  test('receipt: a 4000x3000 noise photo is downscaled below the 1 MB action cap and accepted', async ({ page, pay, visitor }) => {
    test.setTimeout(180_000);
    const id = await registerSingles(page, pay, visitor.email);
    const registration = card(page, pay.reg.eventName);
    const postedFileSizes = await trackPostedFiles(page);
    await attachNoisePhoto(page, FILE_LABEL);
    await registration.getByRole('button', { name: 'Gửi ảnh', exact: true }).click();
    await expect(registration).toContainText('Đã gửi ảnh lúc', { timeout: 60_000 });
    expect((await pay.row(id)).receiptUploadedAt).not.toBeNull();
    const sizes = await postedFileSizes();
    expect(sizes, 'one file was posted').toHaveLength(1);
    expect(Math.max(...sizes), 'the posted file').toBeLessThan(1_048_576);
    expect(Math.max(...sizes), 'a real image, not an empty file').toBeGreaterThan(50_000);
  });

  test('receipt: sending after BTC already confirmed shows the not-awaiting copy', async ({ page, pay, visitor }) => {
    const id = await registerSingles(page, pay, visitor.email);
    const registration = card(page, pay.reg.eventName);
    await pay.markPaid(id);
    await registration.getByLabel(FILE_LABEL).setInputFiles({ name: 'ck.png', mimeType: 'image/png', buffer: PNG });
    await registration.getByRole('button', { name: 'Gửi ảnh', exact: true }).click();
    await expect(registration.getByRole('alert')).toHaveText('Đăng ký này không còn chờ chuyển khoản.');
  });

  test('after BTC confirms the money: paid pill and line, no QR, no receipt form', async ({ page, pay, visitor }) => {
    const id = await registerSingles(page, pay, visitor.email);
    await pay.markPaid(id);
    await page.reload();
    const registration = card(page, pay.reg.eventName);
    await expect(registration.getByText('Đã thanh toán', { exact: true })).toBeVisible();
    await expect(registration).toContainText('Đã thanh toán lúc');
    await expect(registration.getByRole('img', NO_QR)).toHaveCount(0);
    await expect(registration.getByLabel(FILE_LABEL)).toHaveCount(0);
  });

  test('after a paid registration is rejected: refund pending, then refunded', async ({ page, pay, visitor }) => {
    const id = await registerSingles(page, pay, visitor.email);
    await pay.refund(id, false);
    await page.reload();
    const registration = card(page, pay.reg.eventName);
    await expect(registration.getByText('Chờ hoàn tiền', { exact: true })).toBeVisible();
    await expect(registration).toContainText(`BTC sẽ hoàn lại ${FEE}.`);
    await pay.refund(id, true);
    await page.reload();
    await expect(registration.getByText('Đã hoàn tiền', { exact: true })).toBeVisible();
    await expect(registration).toContainText('BTC đã hoàn tiền.');
    await expect(registration.getByRole('img', NO_QR)).toHaveCount(0);
  });

  test('after the deadline sweep: cancelled for payment expiry', async ({ page, pay, visitor }) => {
    const id = await registerSingles(page, pay, visitor.email);
    await pay.expire(id);
    await page.reload();
    const registration = card(page, pay.reg.eventName);
    await expect(registration).toContainText('Đã hủy vì hết hạn chuyển khoản.');
    await expect(registration.getByRole('img', NO_QR)).toHaveCount(0);
  });

  test('past the deadline with a receipt (sweep skips it): receipt line instead of overdue, no QR, no upload', async ({ page, pay, visitor }) => {
    const id = await registerSingles(page, pay, visitor.email);
    await pay.sendReceipt(id);
    await pay.pastDue(id);
    await page.reload();
    const registration = card(page, pay.reg.eventName);
    await expect(registration).toContainText('BTC sẽ đối chiếu và xác nhận.');
    await expect(registration).not.toContainText('Đã hết hạn chuyển khoản.');
    await expect(registration.getByRole('img', NO_QR)).toHaveCount(0);
    await expect(registration.getByLabel(FILE_LABEL)).toHaveCount(0);
  });

  test('past the deadline without a receipt: overdue line, no QR, no upload', async ({ page, pay, visitor }) => {
    const id = await registerSingles(page, pay, visitor.email);
    await pay.pastDue(id);
    await page.reload();
    // The worker's expiry sweep (every 5 minutes) may take the row between the two statements; then there is nothing to check.
    test.skip((await pay.row(id)).status === 'CANCELLED', 'the expiry sweep ran in between');
    const registration = card(page, pay.reg.eventName);
    await expect(registration).toContainText('Đã hết hạn chuyển khoản.');
    await expect(registration).not.toContainText('Chuyển khoản trước');
    await expect(registration.getByRole('img', NO_QR)).toHaveCount(0);
    await expect(registration.getByLabel(FILE_LABEL)).toHaveCount(0);
  });

  test('cancel confirm: plain for a bare request, receipt warning once a receipt is sent, refund text once paid', async ({ page, pay, visitor }) => {
    const id = await registerSingles(page, pay, visitor.email);
    expect(await confirmTextOf(page, pay)).toEqual(['Bạn chắc chắn muốn hủy đăng ký này?']);
    await pay.sendReceipt(id);
    await page.reload();
    expect(await confirmTextOf(page, pay)).toEqual(['Bạn đã gửi ảnh chuyển khoản. Nếu hủy, hãy liên hệ ban tổ chức để được hoàn tiền. Bạn chắc chắn muốn hủy?']);
    await pay.markPaid(id);
    await page.reload();
    expect(await confirmTextOf(page, pay)).toEqual(['Đăng ký này đã thanh toán; nếu hủy, BTC sẽ hoàn tiền sau. Bạn chắc chắn muốn hủy?']);
  });
});
