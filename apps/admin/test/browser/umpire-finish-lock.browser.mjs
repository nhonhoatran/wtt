// Umpire page after "Kết thúc trận" with the server setting on: +1 and "Sửa tỷ số ván" are off with a visible reason, "Hoàn tác" works,
// "Hủy kết thúc" reopens, and a finish made at the desk shows on the phone without a reload. The point API is the fake in umpire-point-support.mjs.
import { describe, it } from 'node:test';
import { expect } from './request-foundation-support.mjs';
import { useHarness } from './phone-score-entry-support.mjs';
import { fakeServer, openUmpire, pagePos, setNetwork } from './umpire-point-support.mjs';

useHarness();

const left = (page) => page.getByRole('button', { name: 'Cộng 1 điểm cho An Nguyễn' });
const right = (page) => page.getByRole('button', { name: 'Cộng 1 điểm cho Bình Trần' });
const undo = (page) => page.getByRole('button', { name: /Hoàn tác/ });
const edit = (page) => page.getByRole('button', { name: /Sửa tỷ số ván/ });
const unfinish = (page) => page.getByRole('button', { name: 'Hủy kết thúc' });
const WARNING = /Trận đã được báo kết thúc\. Bấm "Hủy kết thúc"/;
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

const HELD = (n) => `Trận đã được báo kết thúc. Còn ${n} điểm chưa gửi.`;
const fits = (page) => page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth);

/** n taps made offline, the desk finishes the match, the phone comes back: the server refuses them with MATCH_FINISHED and the phone holds them. */
async function holdTaps(server, width, taps) {
  const opened = await openUmpire(server, width);
  const { page, context } = opened;
  await expect(left(page)).toBeVisible();
  await setNetwork(context, server, false);
  for (let i = 0; i < taps; i += 1) await left(page).click();
  server.s.finishedAt = '2026-12-08T09:00:00.000Z';
  await setNetwork(context, server, true);
  await expect(page.getByText(HELD(taps))).toBeVisible({ timeout: 20_000 });
  return opened;
}

for (const width of [360, 390]) {
  describe(`umpire held taps after Kết thúc trận at ${width}px`, () => {
    it('keeps the taps (nothing dropped, nothing resent), shows both actions, fits the screen', async () => {
      const server = fakeServer();
      const { page, context, errors } = await holdTaps(server, width, 2);
      await expect(page.getByRole('button', { name: 'Hủy kết thúc và gửi' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Bỏ 2 điểm' })).toBeVisible();
      await expect(left(page)).toBeDisabled();
      expect(server.lastSeq()).toBe(0);
      const posts = server.s.posts.length;
      expect(await fits(page)).toBe(true);
      await page.waitForTimeout(2500);
      expect(server.s.posts.length).toBe(posts);
      await page.reload();
      await expect(page.getByText(HELD(2))).toBeVisible({ timeout: 20_000 });
      expect(errors).toEqual([]);
      await context.close();
    });

    it('"Hủy kết thúc và gửi" cancels the finish, then the held taps go out in order', async () => {
      const server = fakeServer();
      const { page, context } = await holdTaps(server, width, 2);
      await page.getByRole('button', { name: 'Hủy kết thúc và gửi' }).click();
      await expect.poll(() => server.lastSeq(), { timeout: 20_000 }).toBe(2);
      expect(server.s.finishCalls).toEqual(['DELETE']);
      expect(server.s.log.map((e) => e.seq)).toEqual([1, 2]);
      await expect(page.getByText(/Còn d+ điểm chưa gửi/)).toHaveCount(0);
      await expect(left(page)).toBeEnabled();
      await context.close();
    });

    it('a finish cancelled at the desk releases the held taps by itself', async () => {
      const server = fakeServer();
      const { page, context } = await holdTaps(server, width, 2);
      server.s.finishedAt = null;
      await expect.poll(() => server.lastSeq(), { timeout: 25_000 }).toBe(2);
      await expect(page.getByText(/Còn d+ điểm chưa gửi/)).toHaveCount(0);
      await context.close();
    });

    it('turning the lock setting off releases the held taps', async () => {
      const server = fakeServer();
      const { page, context } = await holdTaps(server, width, 2);
      server.s.lockAfterFinish = false;
      await expect.poll(() => server.lastSeq(), { timeout: 25_000 }).toBe(2);
      await expect(page.getByText(/Còn d+ điểm chưa gửi/)).toHaveCount(0);
      await context.close();
    });

    it('"Bỏ N điểm" asks first, then drops the taps and shows the server score', async () => {
      const server = fakeServer();
      const { page, context } = await holdTaps(server, width, 2);
      await page.getByRole('button', { name: 'Bỏ 2 điểm' }).first().click();
      await page.locator('.ant-popover').getByRole('button', { name: 'Giữ lại' }).click();
      await expect(page.getByText(HELD(2))).toBeVisible();
      await page.getByRole('button', { name: 'Bỏ 2 điểm' }).first().click();
      await page.locator('.ant-popover:not(.ant-popover-hidden) button.ant-btn-primary').click();
      await expect(page.getByText(/Còn d+ điểm chưa gửi/)).toHaveCount(0);
      await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible();
      expect(server.lastSeq()).toBe(0);
      await expect(page.getByText(WARNING)).toBeVisible();
      await context.close();
    });

    it('"Hoàn tác" takes back the held taps first, and the last one releases the alert', async () => {
      const server = fakeServer();
      const { page, context } = await holdTaps(server, width, 2);
      await undo(page).click();
      await expect(page.getByText(HELD(1))).toBeVisible();
      await undo(page).click();
      await expect(page.getByText(/Còn d+ điểm chưa gửi/)).toHaveCount(0);
      expect(server.lastSeq()).toBe(0);
      expect(server.s.finishCalls).toEqual([]);
      await context.close();
    });

    it('a desk save while taps are held still drops them on release and says so', async () => {
      const server = fakeServer();
      const { page, context } = await holdTaps(server, width, 2);
      server.deskSet(1, 5, 1);
      server.s.finishedAt = null;
      await expect(page.getByText(/Đã bỏ 2 điểm chưa gửi/)).toBeVisible({ timeout: 25_000 });
      await context.close();
    });
  });
}

for (const width of [360, 390, 1440]) {
  describe(`umpire finish lock at ${width}px`, () => {
    it('finishing disables +1 and edit with a visible reason; undo works; Hủy kết thúc reopens', async () => {
      const server = fakeServer();
      server.s.lockAfterFinish = true;
      const { page, context, errors } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      await left(page).click();
      await expect.poll(() => server.lastSeq()).toBe(1);
      const before = await pagePos(page, left(page));
      await page.locator('button.ant-btn-block', { hasText: 'Kết thúc trận' }).click();
      await page.locator('.ant-popover button.ant-btn-primary').click();
      await expect(unfinish(page)).toBeVisible();
      await expect(page.getByText(WARNING)).toBeVisible();
      await expect(left(page)).toBeDisabled();
      await expect(right(page)).toBeDisabled();
      await expect(edit(page)).toBeDisabled();
      await expect(undo(page)).toBeEnabled();
      expect(await noOverflow(page)).toBe(true);
      expect(await pagePos(page, left(page))).toEqual(before);
      await undo(page).click();
      await expect.poll(() => server.state().current.score1).toBe(0);
      await unfinish(page).click();
      await expect(left(page)).toBeEnabled();
      await expect(page.getByText(WARNING)).toHaveCount(0);
      expect(errors).toEqual([]);
      await context.close();
    });

    it('a finish made at the desk shows on the phone after the next refresh (bar and block)', async () => {
      const server = fakeServer();
      server.s.lockAfterFinish = true;
      const { page, context } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      await expect(page.locator('button.ant-btn-block', { hasText: 'Kết thúc trận' })).toBeVisible();
      server.s.finishedAt = '2026-12-08T09:00:00.000Z';
      await expect(unfinish(page)).toBeVisible({ timeout: 20_000 });
      await expect(left(page)).toBeDisabled();
      await expect(page.getByText(WARNING)).toBeVisible();
      await context.close();
    });

    it('with the setting off the phone keeps taking points after Kết thúc trận', async () => {
      const server = fakeServer();
      server.s.lockAfterFinish = false;
      const { page, context } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      await page.locator('button.ant-btn-block', { hasText: 'Kết thúc trận' }).click();
      await page.locator('.ant-popover button.ant-btn-primary').click();
      await expect(unfinish(page)).toBeVisible();
      await expect(left(page)).toBeEnabled();
      await left(page).click();
      await expect.poll(() => server.lastSeq()).toBe(1);
      await expect(page.getByText(WARNING)).toHaveCount(0);
      await context.close();
    });
  });
}
