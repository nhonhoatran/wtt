import { waitForMail } from './support/mailpit';
import { OnlineRegistrationWorld, signInThroughForm, test, type PlayerKey } from './support/online-registration-world';
import { expect } from './support/content-fixture';
import type { Page } from '@playwright/test';

type Visitor = Awaited<ReturnType<OnlineRegistrationWorld['visitor']>>;
const BTC_NOTE = '<img src=x onerror=alert(1)> & ghi chú BTC';

const card = (page: Page, text: string | RegExp) => page.getByRole('article').filter({ hasText: text });

async function signInToAccount(page: Page, visitor: Visitor) {
  await signInThroughForm(page, visitor.email);
  await expect(page).toHaveURL(/\/vi\/account$/);
}

/** Search by public name, send the claim from the result row. */
async function claimThroughSearch(page: Page, name: string) {
  await page.getByLabel('Tìm VĐV theo tên').fill(name);
  await page.getByRole('button', { name: 'Tìm', exact: true }).click();
  await page.getByRole('button', { name: 'Gửi yêu cầu liên kết', exact: true }).click();
  await expect(card(page, name)).toContainText('Chờ duyệt');
}

async function claimAndApprove(page: Page, reg: OnlineRegistrationWorld, visitor: Visitor, key: PlayerKey, note?: string) {
  await signInToAccount(page, visitor);
  const player = reg.players[key];
  await claimThroughSearch(page, player.publicName);
  await reg.approveClaim(await reg.claimIdFor(visitor.email, player.id), note);
  await page.reload();
  await expect(card(page, player.publicName)).toContainText('Đã duyệt');
}

async function submitRegistration(page: Page, reg: OnlineRegistrationWorld, code: 'MS' | 'MD', partnerName?: string) {
  await page.goto(`/vi/account/register/${reg.slug}`);
  await page.getByLabel('Nội dung thi đấu').selectOption(reg.subEvents[code].id);
  if (partnerName) {
    await page.getByLabel('Tìm đồng đội theo tên').fill(partnerName);
    await page.getByRole('button', { name: 'Tìm', exact: true }).click();
    await page.getByRole('button', { name: /^Chọn đồng đội/ }).click();
  }
  await page.getByRole('button', { name: 'Gửi đăng ký', exact: true }).click();
  await expect(page).toHaveURL(/\/vi\/account\?registered=1/);
}

test.describe('online registration journeys (real API, worker, Mailpit)', () => {
  test('event CTA leads signed-out visitors through sign-in back to the register page; foreign next is ignored', async ({ page, reg, visitor }) => {
    await page.goto(`/vi/events/${reg.slug}`);
    await page.getByRole('link', { name: 'Đăng ký thi đấu', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/vi/sign-in\\?next=`));
    await expect(page.getByRole('status')).toContainText('Đăng nhập để tiếp tục đăng ký');
    await signInThroughForm(page, visitor.email);
    await expect(page).toHaveURL(new RegExp(`/vi/account/register/${reg.slug}$`));
    await expect(page.getByRole('heading', { level: 1 })).toContainText(reg.eventName);
    await expect(page.getByText('Bạn cần có hồ sơ VĐV đã liên kết hoặc đã gửi yêu cầu trước khi đăng ký.')).toBeVisible();

  });

  test('foreign next on a fresh sign-in lands on /account', async ({ page, visitor }) => {
    await page.goto('/vi/sign-in?next=https%3A%2F%2Fevil.example');
    await expect(page.locator('input[name="next"]')).toHaveCount(0);
    await signInThroughForm(page, visitor.email);
    await expect(page).toHaveURL(/\/vi\/account$/);
  });

  test('claim: alias is found by alias only, private player never; approval mail escapes the BTC note', async ({ page, reg, visitor }) => {
    await signInToAccount(page, visitor);
    const { alias, hidden } = reg.players;
    for (const name of [alias.legalName, hidden.legalName, hidden.publicName]) {
      await page.getByLabel('Tìm VĐV theo tên').fill(name);
      await page.getByRole('button', { name: 'Tìm', exact: true }).click();
      await expect(page.getByText('Không tìm thấy VĐV phù hợp.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Gửi yêu cầu liên kết' })).toHaveCount(0);
    }
    await claimThroughSearch(page, alias.publicName);
    await expect(page.getByText(alias.legalName)).toHaveCount(0);

    await reg.approveClaim(await reg.claimIdFor(visitor.email, alias.id), BTC_NOTE);
    const mail = await waitForMail(visitor.email, 'đã được duyệt');
    expect(mail.Text).toContain('/vi/account');
    expect(mail.HTML).toContain('&lt;img src=x');
    expect(mail.HTML).not.toContain('<img src=x');
    await page.reload();
    await expect(card(page, alias.publicName)).toContainText('Đã duyệt');
    await expect(card(page, alias.publicName)).toContainText(BTC_NOTE);
  });

  test('men singles: submit, pending, cancel', async ({ page, reg, visitor }, testInfo) => {
    await claimAndApprove(page, reg, visitor, 'single');
    await submitRegistration(page, reg, 'MS');
    await expect(page.getByRole('status').filter({ hasText: 'Đã gửi đăng ký' })).toBeVisible();
    const registration = card(page, reg.eventName);
    if (testInfo.project.name === 'mobile') expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'account overflows 390px').toBe(true);
    await expect(registration).toContainText('Chờ duyệt');
    page.once('dialog', (dialog) => void dialog.accept());
    await registration.getByRole('button', { name: 'Hủy đăng ký' }).click();
    await expect(registration).toContainText('Đã hủy');
    await expect(registration.getByRole('button', { name: 'Hủy đăng ký' })).toHaveCount(0);
  });

  test('newcomer: request a new profile, BTC creates it, mail has no personal data, then register', async ({ page, reg, visitor }) => {
    const name = `Tân Binh ${reg.tag}`;
    await signInToAccount(page, visitor);
    await page.getByLabel('Tìm VĐV theo tên').fill(name);
    await page.getByRole('button', { name: 'Tìm', exact: true }).click();
    await expect(page.getByText('Không tìm thấy VĐV phù hợp.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Thông tin VĐV mới' })).toBeVisible();
    await page.getByLabel(/^Họ và tên/).fill(name);
    await page.getByLabel('Nam', { exact: true }).check();
    await page.getByLabel(/^Ngày sinh/).fill('2008-03-09');
    await page.getByLabel(/^Câu lạc bộ/).fill('CLB tự khai');
    await page.getByRole('button', { name: 'Gửi thông tin', exact: true }).click();
    const request = card(page, name);
    await expect(request).toContainText('Chờ duyệt');
    await expect(request).toContainText('09/03/2008');
    await expect(request).toContainText('CLB tự khai');

    const playerId = await reg.createPlayerFromRequest(await reg.claimIdFor(visitor.email), { club: `CLB BTC ${reg.tag}` });
    expect(playerId).not.toBe('');
    const mail = await waitForMail(visitor.email, 'đã được duyệt');
    for (const text of [mail.Text, mail.HTML]) {
      expect(text).not.toContain('2008-03-09');
      expect(text).not.toContain('09/03/2008');
      expect(text).not.toContain('Tân Binh');
    }
    await page.reload();
    await expect(card(page, name)).toContainText('Đã duyệt');
    await expect(card(page, name)).toContainText(`CLB BTC ${reg.tag}`);

    await page.goto(`/vi/account/register/${reg.slug}`);
    await expect(page.getByLabel('VĐV', { exact: true })).toHaveValue(playerId);
    await submitRegistration(page, reg, 'MS');
    await expect(card(page, reg.eventName)).toContainText('Chờ duyệt');
    await page.goto(`/vi/players?q=${encodeURIComponent(name)}`);
    await expect(page.getByText(name)).toHaveCount(0);
  });

  test('men doubles with a flagged player: needs-review copy, override approval, mail, pair listed publicly', async ({ page, reg, visitor }) => {
    await claimAndApprove(page, reg, visitor, 'female');
    await submitRegistration(page, reg, 'MD', reg.players.partner.publicName);
    await expect(page.getByRole('status').filter({ hasText: 'BTC sẽ kiểm tra thêm điều kiện' })).toBeVisible();
    await expect(card(page, reg.eventName)).toContainText('Chờ duyệt');

    await reg.approveRegistration(await reg.registrationIdFor(visitor.email, 'MD'), { note: 'Duyệt ngoại lệ', overrideReason: 'Ban tổ chức cho phép' });
    await waitForMail(visitor.email, 'Đăng ký thi đấu của bạn đã được duyệt');
    await page.goto('/vi/account');
    await expect(card(page, reg.eventName)).toContainText('Đã duyệt');
    await expect(async () => {
      await page.goto(`/vi/events/${reg.slug}/players/MD`);
      await expect(page.getByText(reg.players.partner.publicName).first()).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByText(reg.players.female.publicName).first()).toBeVisible();
  });

  test('register page is noindex; a published draw closes only its sub-event', async ({ page, reg, visitor, request }) => {
    const response = await request.get(`/vi/account/register/${reg.slug}`, { maxRedirects: 0 });
    expect(response.headers()['x-robots-tag']).toContain('noindex');

    await claimAndApprove(page, reg, visitor, 'locker');
    await reg.publishDraw('MS');
    try {
      await page.goto(`/vi/account/register/${reg.slug}`);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
      const subEvent = page.getByLabel('Nội dung thi đấu');
      await expect(subEvent.locator(`option[value="${reg.subEvents.MD.id}"]`)).toHaveCount(1);
      await expect(subEvent.locator(`option[value="${reg.subEvents.MS.id}"]`)).toHaveCount(0);
      await expect(async () => {
        await page.goto(`/vi/events/${reg.slug}`);
        await expect(page.getByRole('link', { name: 'Đăng ký thi đấu', exact: true })).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
    } finally {
      // The world is shared by the worker's other specs: MS must be open again for them.
      await reg.unpublishDraw('MS');
    }
  });
});
