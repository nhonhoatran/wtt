// Flips the global `publicAccounts.enabled` switch: must run with --workers=1 (CI does), never in parallel with other account specs.
import { expect } from './support/content-fixture';
import { withPublicAccountsEnabled } from './support/content-settings';
import { signInThroughForm, test } from './support/online-registration-world';

// publicAccounts.enabled is global: one project owns this probe, with a version-checked restore in finally.
test.describe.configure({ mode: 'serial' });
test.skip(({ isMobile }) => isMobile, 'Global public-accounts switch is exercised once per run');

test.describe('public accounts master switch (real API)', () => {
  test('open by default: header links and the registration CTA are shown', async ({ page, reg }) => {
    await page.goto(`/vi/events/${reg.slug}`);
    await expect(page.locator('header').getByRole('link', { name: 'Đăng nhập', exact: true }).first()).toBeAttached();
    await expect(page.getByRole('link', { name: 'Đăng ký thi đấu', exact: true })).toBeVisible();
  });

  test('closed: no account links, no registration CTA, closed notice on every account page', async ({ page, cms, reg }) => {
    await withPublicAccountsEnabled(cms, false, async () => {
      await page.goto(`/vi/events/${reg.slug}`);
      await expect(page.locator('header').getByRole('link', { name: /^(Đăng nhập|Tài khoản)$/ })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Đăng ký thi đấu', exact: true })).toHaveCount(0);

      for (const path of ['sign-up', 'sign-in', 'verify-email', 'forgot-password', 'reset-password', 'account', `account/register/${reg.slug}`]) {
        const response = await page.goto(`/vi/${path}`);
        expect(response?.status(), path).toBe(200);
        await expect(page.getByRole('heading', { level: 1 }), path).toHaveText('Tài khoản người xem đang tạm đóng');
        await expect(page.getByRole('button', { name: 'Đăng xuất' }), path).toHaveCount(0);
      }
      await page.goto('/en/account');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Visitor accounts are temporarily closed');
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    });
    await page.goto('/vi/sign-in');
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Tài khoản người xem đang tạm đóng');
  });

  test('closed: a signed-in visitor sees the notice with sign-out, which clears the cookie', async ({ page, cms, visitor }) => {
    await signInThroughForm(page, visitor.email);
    await expect(page).toHaveURL(/\/vi\/account$/);
    await withPublicAccountsEnabled(cms, false, async () => {
      await page.goto('/vi/account');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tài khoản người xem đang tạm đóng');
      await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
      await expect(page).toHaveURL(/\/vi$/);
      await page.goto('/vi/account');
      await expect(page.getByRole('button', { name: 'Đăng xuất' })).toHaveCount(0);
    });
  });
});
