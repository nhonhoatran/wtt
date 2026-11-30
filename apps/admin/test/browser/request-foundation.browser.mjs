// Transport, banner and warning behaviour on the real /player-claims route (decision modal = the useApiMutation pilot).
import path from 'node:path';
import { test } from 'node:test';
import { artifacts, banner, decision, expect, open, relogin, sendApproval, useHarness } from './request-foundation-support.mjs';

const harness = useHarness();

for (const width of [390, 1440]) {
  test(`a silent server shows the timeout text after 20 s at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(harness, width, { approve: [() => new Promise(() => undefined)], clock: true });
    try {
      await sendApproval(page, state);
      await page.clock.runFor(21_000);
      await expect(decision(page).getByText('Máy chủ không phản hồi kịp. Thao tác có thể đã được lưu, kiểm tra lại trước khi gửi lại.')).toBeVisible();
      await expect(banner(page)).toBeHidden();
    } finally { await page.context().close(); }
  });

  test(`an unreachable server shows offline text and the banner; the next answer hides it at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(harness, width, { approve: [(route) => route.abort('connectionrefused'), { json: { data: {} } }] });
    try {
      await sendApproval(page, state);
      await expect(decision(page).getByText('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.')).toBeVisible();
      await expect(banner(page)).toBeVisible();
      await expect(page.getByText('Kiểm tra mạng rồi thử lại.', { exact: true })).toBeVisible();
      await page.screenshot({ path: path.join(artifacts, `${width}-offline.png`), fullPage: true });
      await sendApproval(page, state);
      await expect(page.getByText('Đã duyệt yêu cầu liên kết')).toBeVisible();
      await expect(banner(page)).toBeHidden();
    } finally { await page.context().close(); }
  });

  test(`the browser going offline and back toggles the banner at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, context } = await open(harness, width);
    try {
      await expect(banner(page)).toBeHidden();
      await context.setOffline(true);
      await expect(banner(page)).toBeVisible();
      await context.setOffline(false);
      await expect(banner(page)).toBeHidden();
    } finally { await context.close(); }
  });

  test(`reply warnings show as a warning toast next to the success text at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(harness, width, { approve: [{ json: { data: {}, warnings: ['ACCOUNT_NOTICE_DELAYED'] } }] });
    try {
      await sendApproval(page, state);
      await expect(page.getByText('Đã lưu. Email thông báo cho người xem sẽ gửi chậm')).toBeVisible();
      await expect(page.getByText('Đã duyệt yêu cầu liên kết')).toBeVisible();
    } finally { await page.context().close(); }
  });

  test(`ACCOUNT_DISABLED goes to /login with its reason and without the re-login modal at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(harness, width, { approve: [{ status: 401, json: { error: { code: 'ACCOUNT_DISABLED', message: 'Account is disabled' } } }] });
    try {
      await sendApproval(page, state);
      await expect(page).toHaveURL(`${harness.origin}/login`);
      await expect(page.getByText('Tài khoản đã bị khóa.')).toBeVisible();
      await expect(relogin(page)).toBeHidden();
    } finally { await page.context().close(); }
  });
}
