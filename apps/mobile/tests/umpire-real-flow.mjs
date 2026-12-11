import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '../../client/node_modules/@playwright/test/index.mjs';

if (!process.env.MOBILE_REAL_FLOW) throw new Error('Start this probe through the explicit API mobile browser fixture');
const { mode, matchId, eventSlug, user, password, replacement, target, need, directory } = JSON.parse(process.env.MOBILE_REAL_FLOW);
const origin = process.env.MOBILE_PREVIEW_URL;
const site = process.env.MOBILE_SITE_URL;
const checks = [];
const errors = [];
let passed = false;
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'vi-VN' });
const page = await context.newPage();
page.on('pageerror', (error) => errors.push(error.message));
page.setDefaultTimeout(30_000);

async function send(action, click, method = 'POST') {
  const response = page.waitForResponse((value) => value.url().startsWith(`${site}/api/mobile/staff/v1/`)
    && value.url().endsWith(action) && value.request().method() === method);
  await click();
  expect((await response).status(), `Gateway ${method} ${action}`).toBe(200);
}
async function finishAndConfirm() {
  await expect(page.getByRole('button', { name: 'Kiểm tra kết quả', exact: true })).toBeEnabled();
  checks.push('Deciding game records finish while result still needs a distinct review');
  await page.getByRole('button', { name: 'Kiểm tra kết quả', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kiểm tra trước khi chốt', exact: true })).toBeVisible();
  await send('/confirm', () => page.getByRole('button', { name: 'Xác nhận kết quả', exact: true }).click());
  await expect(page.getByText('Trận này hiện chỉ được xem. Kiểm tra trạng thái và phân công trước khi nhập điểm.', { exact: true })).toBeVisible();
  checks.push('Confirmation publishes OFFICIAL result and closes scoring');
}
async function finishAndResume() {
  await expect(page.getByRole('button', { name: 'Kết thúc trận', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Kết thúc trận', exact: true }).click();
  await send('/finish', () => page.getByRole('button', { name: 'Đồng ý', exact: true }).click());
  const resume = page.getByRole('button', { name: 'Hủy kết thúc trận', exact: true });
  await expect(resume).toBeEnabled();
  await resume.click();
  await send('/finish', () => page.getByRole('button', { name: 'Đồng ý', exact: true }).click(), 'DELETE');
  await expect(page.getByRole('button', { name: 'Kết thúc trận', exact: true })).toBeEnabled();
  checks.push('Manual finish and cancel finish retain LIVE play without confirming the result');
}
async function editPoint(score1, score2) {
  await expect(page.getByRole('button', { name: 'Sửa điểm ván hiện tại', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Sửa điểm ván hiện tại', exact: true }).click();
  await page.getByLabel('Điểm bên 1', { exact: true }).fill(String(score1));
  await page.getByLabel('Điểm bên 2', { exact: true }).fill(String(score2));
  await send('/points', () => page.getByRole('button', { name: 'Lưu điểm sửa', exact: true }).click());
  await expect(page.getByText('Điểm đã đồng bộ', { exact: true })).toBeVisible();
}
try {
  if (mode === 'GAME') {
    const staffReads = [];
    const record = (request) => {
      if (request.url().startsWith(`${site}/api/mobile/staff/v1`)) staffReads.push(request.method());
    };
    page.on('request', record);
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: /Giải đấu/ }).click();
    const eventLink = page.locator(`a[href="/events/${eventSlug}"]`);
    await expect(eventLink).toBeVisible();
    await eventLink.click();
    await expect(page.getByText('Nội dung thi đấu', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Lịch thi đấu', exact: true }).click();
    await expect(page.getByRole('heading', { name: /S01/ })).toBeVisible();
    expect(staffReads).toEqual([]);
    page.off('request', record);
    checks.push('Signed-out public events, detail and schedule use only public gateway requests');
  }
  await page.goto(`${origin}/umpire`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Email', { exact: true }).fill(user.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await send('/auth/sign-in', () => page.getByRole('button', { name: 'Đăng nhập', exact: true }).click());
  if (mode === 'GAME') {
    await page.getByLabel('Mật khẩu hiện tại', { exact: true }).fill(password);
    await page.getByLabel('Mật khẩu mới', { exact: true }).fill(replacement);
    await page.getByLabel('Nhập lại mật khẩu mới', { exact: true }).fill(replacement);
    await send('/auth/change-password', () => page.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click());
    checks.push('Temporary password rotates through the real auth gateway');
  }
  const matchLink = page.locator(`a[href="/umpire/matches/${matchId}"]`);
  await expect(matchLink).toBeVisible();
  await matchLink.click();
  await page.waitForURL(`**/umpire/matches/${matchId}`);
  checks.push('Assigned list opens the permitted match');
  if (mode === 'GAME') {
    await send('/start', () => page.getByRole('button', { name: 'Bắt đầu trận', exact: true }).click());
    await expect(page.getByRole('button', { name: 'Thêm ván', exact: true })).toBeEnabled();
    for (let game = 0; game < need; game++) {
      await page.getByRole('button', { name: 'Thêm ván', exact: true }).click();
      const fields = page.getByRole('textbox', { name: / · Điểm$/ });
      await fields.nth(game * 2).fill(String(target));
      await fields.nth(game * 2 + 1).fill('0');
      if (game === 0) {
        await send('/save-progress', () => page.getByRole('button', { name: 'Lưu điểm các ván', exact: true }).click());
        await expect(page.getByText('Điểm các ván đã được lưu.', { exact: true })).toBeVisible();
        await finishAndResume();
      }
    }
    await send('/save-progress', () => page.getByRole('button', { name: 'Lưu điểm các ván', exact: true }).click());
    await expect(page.getByText('Điểm các ván đã được lưu.', { exact: true })).toBeVisible();
    checks.push('GAME start and completed games persist with current optimistic version');
  } else {
    const tap = page.getByRole('button', { name: /^Thêm điểm cho / }).first();
    await expect(tap).toBeEnabled();
    await send('/points', () => tap.click());
    await send('/points', () => page.getByRole('button', { name: 'Hoàn tác điểm', exact: true }).click());
    checks.push('POINT and UNDO reach the real server sequence');
    await finishAndResume();
    await editPoint(target - 2, 0);
    await send('/points', () => tap.click());
    await context.setOffline(true);
    await tap.click();
    await expect(page.getByText('Thao tác chờ gửi: 1', { exact: true })).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText('Điểm đã đồng bộ', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(`Ván 1: ${target}–0`, { exact: true })).toBeVisible();
    checks.push('Offline point persists and retries once against the real backend');
    for (let game = 1; game < need; game++) await editPoint(target, 0);
    checks.push('Score correction completes each game using the shared score rules');
  }
  await finishAndConfirm();
  await page.screenshot({ path: path.join(directory, `${mode.toLowerCase()}-390.png`), fullPage: true });
  await page.setViewportSize({ width: 820, height: 1180 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  checks.push('Tablet viewport fits without horizontal overflow');
  expect(errors).toEqual([]);
  passed = true;
} catch (error) {
  await context.setOffline(false);
  await page.screenshot({ path: path.join(directory, `${mode.toLowerCase()}-failure.png`), fullPage: true }).catch(() => undefined);
  throw error;
} finally {
  await writeFile(path.join(directory, `${mode.toLowerCase()}-receipt.json`), JSON.stringify({ mode, status: passed ? 'pass' : 'fail', checks, errors, actualBackend: true }, null, 2));
  await browser.close();
}
