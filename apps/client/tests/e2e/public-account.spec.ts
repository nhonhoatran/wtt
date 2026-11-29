import { randomInt, randomUUID } from 'node:crypto';
import { test as base, expect, type Page } from '@playwright/test';
import { deleteMailsTo, linkFrom, waitForMail } from './support/mailpit';

const PASSWORD = 'Correct-Horse-9';
const NEW_PASSWORD = 'Battery-Staple-7';
const SESSION_COOKIE = '__Secure-kamito-public.session_token';

/** Throwaway address per test; its Mailpit messages are removed afterwards. */
const test = base.extend<{ email: string }>({
  email: async ({}, use) => {
    const email = `pa-${randomUUID()}@test.kamito.local`;
    await use(email);
    await deleteMailsTo(email);
  },
  page: async ({ page }, use) => {
    // Each test gets its own client IP so the per-IP auth limits never couple tests together.
    await page.setExtraHTTPHeaders({ 'x-real-ip': `198.19.${randomInt(1, 255)}.${randomInt(1, 255)}` });
    await use(page);
  },
});

async function signUp(page: Page, email: string, name: string, locale: 'vi' | 'en' = 'vi') {
  const labels = locale === 'vi'
    ? { name: 'Tên hiển thị', password: 'Mật khẩu', submit: 'Đăng ký', success: /Nếu email hợp lệ/ }
    : { name: 'Display name', password: 'Password', submit: 'Sign up', success: /If the email is valid/ };
  await page.goto(`/${locale}/sign-up`);
  await page.getByLabel(labels.name, { exact: true }).fill(name);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel(labels.password, { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: labels.submit, exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(labels.success);
}

async function verifyThroughMail(page: Page, email: string, subjectPart: string, locale: 'vi' | 'en' = 'vi') {
  const link = linkFrom(await waitForMail(email, subjectPart));
  await page.goto(link);
  await expect(page).toHaveURL(new RegExp(`/${locale}/verify-email$`)); // fragment stripped from the address bar
  await page.getByRole('button', { name: locale === 'vi' ? 'Xác minh email' : 'Verify email', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/account$`));
}

/** Header account/sign-in link, desktop `.actions` or the mobile menu panel, whichever the viewport shows. */
async function headerLink(page: Page, name: string, mobile: boolean) {
  if (mobile) await page.locator('header details > summary').click();
  const link = page.locator('header').getByRole('link', { name, exact: true }).filter({ visible: true });
  await expect(link).toHaveCount(1);
  return link;
}

const noHorizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('public account lifecycle (real API, worker and Mailpit)', () => {
  test('sign-up, verify by mailed link, rename, reload, sign out', async ({ page, context, email }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    await signUp(page, email, 'Người xem thử');
    await verifyThroughMail(page, email, 'Xác minh');

    await expect(page.getByRole('heading', { level: 1, name: 'Tài khoản của bạn' })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);
    await expect(await headerLink(page, 'Tài khoản', mobile)).toHaveAttribute('href', '/vi/account');

    const cookies = await context.cookies();
    const session = cookies.find((cookie) => cookie.name === SESSION_COOKIE);
    expect(session, 'public session cookie').toBeDefined();
    expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', domain: 'localhost', path: '/' });
    expect(cookies.filter((cookie) => /better-auth/.test(cookie.name) && !cookie.name.includes('kamito-public'))).toEqual([]);

    await page.getByLabel('Tên hiển thị', { exact: true }).fill('Tên mới');
    await page.getByRole('button', { name: 'Lưu tên', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Đã lưu thay đổi.');
    await page.reload();
    await expect(page.getByLabel('Tên hiển thị', { exact: true })).toHaveValue('Tên mới');

    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await expect(page).toHaveURL(/\/vi$/);
    await expect(await headerLink(page, 'Đăng nhập', mobile)).toHaveAttribute('href', '/vi/sign-in');
    expect((await context.cookies()).find((cookie) => cookie.name === SESSION_COOKIE)).toBeUndefined();
  });

  test('sign-in before verification offers resend and a second mail arrives', async ({ page, email }) => {
    await signUp(page, email, 'Chưa xác minh');
    await waitForMail(email, 'Xác minh');
    await page.goto('/vi/sign-in');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.locator('main').getByRole('alert')).toContainText('Email chưa được xác minh');
    await expect(page.getByRole('heading', { name: 'Gửi lại liên kết xác minh' })).toBeVisible();
    await page.getByRole('button', { name: 'Gửi lại liên kết', exact: true }).click();
    await expect(page.getByRole('status').last()).toContainText('chúng tôi đã gửi liên kết mới');
    await waitForMail(email, 'Xác minh', { count: 2 });
  });

  test('forgot password (en): reset link, banner, old password rejected, new password works', async ({ page, email }) => {
    await signUp(page, email, 'Reset User', 'en');
    await verifyThroughMail(page, email, 'Verify your email', 'en');
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/en$/);

    await page.goto('/en/forgot-password');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByRole('button', { name: 'Send link', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('we have sent a password reset link');
    const link = linkFrom(await waitForMail(email, 'Reset your password'));
    await page.goto(link);
    await expect(page).toHaveURL(/\/en\/reset-password$/);
    await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Reset password', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/sign-in\?reset=1$/);
    await expect(page.getByRole('status')).toHaveText('Password reset. Please sign in with your new password.');

    const signIn = async (password: string) => {
      await page.getByLabel('Email', { exact: true }).fill(email);
      await page.getByLabel('Password', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    };
    await signIn(PASSWORD);
    await expect(page.locator('main').getByRole('alert')).toHaveText('Incorrect email or password.');
    await signIn(NEW_PASSWORD);
    await expect(page).toHaveURL(/\/en\/account$/);
  });

  test('signed-out /account redirects to sign-in; auth pages are noindex', async ({ page, request }) => {
    await page.goto('/vi/account');
    await expect(page).toHaveURL(/\/vi\/sign-in$/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    const response = await request.get('/vi/sign-in');
    expect(response.headers()['x-robots-tag']).toContain('noindex');
    expect(response.headers()['cache-control']).toMatch(/no-store|private/);
  });

  test('public pages fit a 390px viewport and sign-in works from the keyboard alone', async ({ page, email }, testInfo) => {
    for (const path of ['sign-in', 'sign-up', 'forgot-password', 'verify-email', 'reset-password']) {
      await page.goto(`/vi/${path}`);
      await expect(page.locator('main h1')).toBeVisible();
      if (testInfo.project.name === 'mobile') expect(await noHorizontalOverflow(page), `${path} overflows`).toBe(true);
    }
    await page.goto('/vi/sign-in');
    const emailField = page.getByLabel('Email', { exact: true });
    for (let presses = 0; presses < 40 && !(await emailField.evaluate((element) => element === document.activeElement)); presses++) {
      await page.keyboard.press('Tab');
    }
    await expect(emailField).toBeFocused();
    await page.keyboard.type(email);
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Mật khẩu', { exact: true })).toBeFocused();
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press('Enter');
    await expect(page.locator('main').getByRole('alert')).toHaveText('Email hoặc mật khẩu không đúng.');
  });
});
