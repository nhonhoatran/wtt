import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '../../client/node_modules/@playwright/test/index.mjs';
import { umpireFixture } from './umpire-smoke-fixture.mjs';
import { gameFlow } from './umpire-smoke-game.mjs';
import { queueFlow } from './umpire-smoke-queue.mjs';
import { backToList, button, login } from './umpire-smoke-support.mjs';

const origin = process.env.MOBILE_PREVIEW_URL || 'http://localhost:8082';
const output = new URL('../../../test-results/mobile-m2/', import.meta.url);
await mkdir(output, { recursive: true });
const fixture = umpireFixture(); const checks = []; const errors = [];
const check = (name) => { checks.push(name); console.log(`PASS ${name}`); };
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'vi-VN', serviceWorkers: 'block' });
await fixture.attach(context); const page = await context.newPage();
page.on('pageerror', (error) => errors.push(error.message)); page.setDefaultTimeout(20_000);
const screenshot = (name) => page.screenshot({ path: fileURLToPath(new URL(name, output)), fullPage: true });
try {
  await page.goto(`${origin}/umpire`, { waitUntil: 'domcontentloaded' });
  await expect(button(page, 'Đăng nhập')).toBeVisible();
  await page.getByRole('button', { name: 'Chuyển sang English', exact: true }).click();
  await expect(button(page, 'Sign in')).toBeVisible();
  check('Phone renders the native staff gate and switches Vietnamese/English');
  await login(page, 'a', 'Temporary-A123!');
  await expect(button(page, 'Change password')).toBeVisible();
  expect(fixture.calls.some((call) => call.path.startsWith('umpire/'))).toBe(false);
  await page.getByLabel('Current password', { exact: true }).fill('Temporary-A123!');
  await page.getByLabel('New password', { exact: true }).fill('Permanent-A123!');
  await page.getByLabel('Repeat new password', { exact: true }).fill('mismatch');
  await button(page, 'Change password').click();
  await expect(page.getByRole('alert').filter({ hasText: /do not match/ })).toBeVisible();
  await page.getByLabel('Repeat new password', { exact: true }).fill('Permanent-A123!');
  await button(page, 'Change password').click();
  await expect(page.getByRole('heading', { name: 'Assigned matches', exact: true })).toBeVisible();
  check('Temporary password blocks private matches, rejects a mismatch and rotates the signed session');
  await screenshot('assigned-phone.png');
  await gameFlow(page, fixture, check); await screenshot('game-phone.png'); await backToList(page);
  await queueFlow(page, fixture, check); await screenshot('point-phone.png'); await backToList(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(page.getByRole('heading', { name: 'Assigned matches', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await screenshot('assigned-tablet.png'); check('Tablet staff layout fits its viewport');
  const persisted = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  expect(persisted).not.toContain('Temporary-A123!'); expect(persisted).not.toContain('Permanent-A123!');
  expect(errors).toEqual([]); expect(fixture.errors).toEqual([]);
  check('No page exceptions, leaked input passwords, ambient cookies or internal secrets in staff requests');
  const receipt = { checkedAt: new Date().toISOString(), status: 'pass', checks, errors,
    backend: 'Playwright route fixture (simulated; no database mutations)', realApiIntegration: false,
    platforms: ['Chromium Expo web preview: 390×844 and 820×1180'], nativeDevices: 'not tested',
    requests: fixture.calls.length, simulatedWrites: fixture.writes.length };
  await writeFile(new URL('umpire-smoke.json', output), JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify(receipt, null, 2));
} catch (error) {
  await screenshot('failure.png').catch(() => undefined);
  await writeFile(new URL('failure.json', output), JSON.stringify({ checkedAt: new Date().toISOString(), status: 'fail',
    backend: 'Playwright route fixture; no database mutations', checks, errors, fixtureErrors: fixture.errors,
    error: String(error), accessibility: await page.locator('body').ariaSnapshot().catch(() => '') }, null, 2));
  throw error;
} finally { await context.close(); await browser.close(); }
