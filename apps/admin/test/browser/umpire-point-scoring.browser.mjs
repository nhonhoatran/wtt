// Umpire point scoring on a phone: taps, offline queue, desk conflict, undo, deciding and confirming. The point API is the fake in
// umpire-point-support.mjs (engine rules); the real service is covered by the API e2e of 04c-1.
import { describe, it } from 'node:test';
import { expect } from './request-foundation-support.mjs';
import { useHarness } from './phone-score-entry-support.mjs';
import { fakeServer, openUmpire, pagePos, setNetwork } from './umpire-point-support.mjs';

useHarness();

const left = (page) => page.getByRole('button', { name: 'Cộng 1 điểm cho An Nguyễn' });
const right = (page) => page.getByRole('button', { name: 'Cộng 1 điểm cho Bình Trần' });
const score = (page, text) => expect(page.getByRole('status').filter({ hasText: 'Ván' })).toHaveText(text);
// The status text is also mirrored into a screen-reader-only live region, so read the visible line only.
const held = (page, text) => page.locator('p', { hasText: text });
const tapTimes = async (button, n) => { for (let i = 0; i < n; i += 1) await button.click(); };

for (const width of [360, 390]) {
  describe(`umpire point scoring at ${width}px`, () => {
    it('the two columns are huge targets and 11 taps save the game row', async () => {
      const server = fakeServer();
      const { page, context, errors } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      const box = await left(page).boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(width === 360 ? 0.4 * 640 - 1 : 0.4 * 844 - 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await tapTimes(left(page), 11);
      await expect.poll(() => server.state().games.length).toBe(1);
      expect(server.state().games[0]).toMatchObject({ score1: 11, score2: 0 });
      await expect(page.getByRole('list', { name: 'Các ván đã xong' })).toHaveText('Ván 1: 11–0');
      await score(page, 'Ván 2: An Nguyễn 0, Bình Trần 0');
      await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible();
      expect(errors).toEqual([]);
      await context.close();
    });

    it('offline taps are kept on the phone, then sent once in order when the network is back', async () => {
      const server = fakeServer();
      const { page, context } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      await setNetwork(context, server, false);
      await tapTimes(left(page), 2);
      await right(page).click();
      await expect(held(page, 'Mất mạng: đã giữ 3 điểm trên máy')).toBeVisible();
      await score(page, 'Ván 1: An Nguyễn 2, Bình Trần 1');
      expect(server.lastSeq()).toBe(0);
      await setNetwork(context, server, true);
      await expect.poll(() => server.lastSeq(), { timeout: 20_000 }).toBe(3);
      await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible();
      expect(server.s.posts.filter((keys) => keys.length === 3)).toHaveLength(1);
      expect(server.state().current).toMatchObject({ score1: 2, score2: 1 });
      await context.close();
    });

    it('a desk save in between drops the unsent taps, says so and shows the server score', async () => {
      const server = fakeServer();
      const { page, context } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      await tapTimes(left(page), 2);
      await expect.poll(() => server.lastSeq()).toBe(2);
      await setNetwork(context, server, false);
      await right(page).click();
      await expect(held(page, 'Mất mạng: đã giữ 1 điểm trên máy')).toBeVisible();
      server.deskSet(1, 6, 2);
      await setNetwork(context, server, true);
      await expect(page.getByText(/Đã bỏ 1 điểm chưa gửi/)).toBeVisible({ timeout: 20_000 });
      await score(page, 'Ván 1: An Nguyễn 6, Bình Trần 2');
      await tapTimes(left(page), 1);
      await expect.poll(() => server.state().current?.score1).toBe(7);
      await context.close();
    });

    it('undo removes a tap that waits behind a failed send, and sends an UNDO for a saved one', async () => {
      const server = fakeServer();
      const { page, context } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      await setNetwork(context, server, false);
      await left(page).click();
      await expect(held(page, 'Mất mạng: đã giữ 1 điểm trên máy')).toBeVisible();
      await left(page).click();
      await page.getByRole('button', { name: 'Hoàn tác' }).click();
      await score(page, 'Ván 1: An Nguyễn 1, Bình Trần 0');
      await setNetwork(context, server, true);
      await expect.poll(() => server.lastSeq(), { timeout: 20_000 }).toBe(1);
      expect(server.s.posts.flat()).toHaveLength(1);
      await page.getByRole('button', { name: 'Hoàn tác' }).click();
      await expect.poll(() => server.state().current?.score1).toBe(0);
      await context.close();
    });

    it('a send whose answer was lost, then undo: the UNDO is sent and the score ends right (no tap coming back)', async () => {
      const server = fakeServer();
      const { page, context } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      server.s.loseAnswers = 1;
      await left(page).click();
      await expect.poll(() => server.lastSeq()).toBe(1);
      await page.getByRole('button', { name: 'Hoàn tác' }).click();
      await score(page, 'Ván 1: An Nguyễn 0, Bình Trần 0');
      await expect.poll(() => server.lastSeq(), { timeout: 20_000 }).toBe(2);
      expect(server.state().current).toMatchObject({ score1: 0, score2: 0 });
      await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible({ timeout: 20_000 });
      await score(page, 'Ván 1: An Nguyễn 0, Bình Trần 0');
      await context.close();
    });

    it('an umpire who is unassigned mid-match: the next send stops, taps are blocked with the server message', async () => {
      const server = fakeServer();
      const { page, context } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      server.s.forbid = true;
      await left(page).click();
      await expect(page.getByText('Trận này không được phân cho bạn')).toBeVisible();
      await expect(left(page)).toBeDisabled();
      await expect(right(page)).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Hoàn tác' })).toBeDisabled();
      await context.close();
    });

    it('edit game sets the score; swap sides only turns the columns', async () => {
      const server = fakeServer();
      const { page, context } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      await page.getByRole('button', { name: 'Sửa tỷ số ván' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('spinbutton', { name: 'An Nguyễn' }).fill('9');
      await dialog.getByRole('spinbutton', { name: 'Bình Trần' }).fill('4');
      await dialog.getByRole('button', { name: 'Lưu tỷ số' }).click();
      await expect.poll(() => server.state().current?.score1).toBe(9);
      await page.getByRole('button', { name: 'Đổi bên' }).click();
      await expect(page.locator('button[aria-label^="Cộng 1 điểm"]').first()).toHaveAttribute('aria-label', 'Cộng 1 điểm cho Bình Trần');
      await page.reload();
      await expect(page.locator('button[aria-label^="Cộng 1 điểm"]').first()).toHaveAttribute('aria-label', 'Cộng 1 điểm cho Bình Trần');
      await context.close();
    });

    it('the deciding game shows the banner; Chốt kết quả confirms the saved games', async () => {
      const server = fakeServer();
      const { page, context } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      await tapTimes(left(page), 22);
      await expect(page.getByText('Trận đã đủ ván thắng')).toBeVisible();
      await expect(left(page)).toBeDisabled();
      await expect(page.getByRole('link', { name: 'Mở màn nhập tỷ số' })).toBeVisible();
      await page.getByRole('button', { name: 'Chốt kết quả' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Chốt kết quả' }).click();
      await expect(page.getByText('Kết quả đã được chốt')).toBeVisible();
      expect(server.s.confirms).toEqual([{ expectedVersion: 3, resultType: 'NORMAL', games: [{ score1: 11, score2: 0 }, { score1: 11, score2: 0 }] }]);
      await context.close();
    });

    it('Kết thúc trận asks first, waits for unsent taps, and Hủy kết thúc undoes it', async () => {
      const server = fakeServer();
      const { page, context, errors } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      const finish = page.locator('button.ant-btn-block', { hasText: 'Kết thúc trận' });
      const box = await finish.boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(48);
      const before = await pagePos(page, left(page));
      // Taps held on the phone: finishing is blocked until they are saved.
      await setNetwork(context, server, false);
      await left(page).click();
      await expect(held(page, 'Mất mạng: đã giữ 1 điểm trên máy')).toBeVisible();
      await expect(finish).toBeDisabled();
      await setNetwork(context, server, true);
      await expect.poll(() => server.lastSeq(), { timeout: 20_000 }).toBe(1);
      await expect(finish).toBeEnabled({ timeout: 20_000 });
      // Cancel the question: nothing is sent.
      await finish.click();
      await expect(page.getByText('Kết thúc trận này?')).toBeVisible();
      await page.locator('.ant-popover button', { hasText: 'Hủy' }).click();
      await expect(page.locator('.ant-popover:visible')).toHaveCount(0);
      expect(server.s.finishCalls).toEqual([]);
      await finish.click();
      await page.locator('.ant-popover button.ant-btn-primary').click();
      await expect(page.getByRole('button', { name: 'Hủy kết thúc' })).toBeVisible();
      expect(server.s.finishCalls).toEqual(['POST']);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(await pagePos(page, left(page))).toEqual(before);
      await page.getByRole('button', { name: 'Hủy kết thúc' }).click();
      await expect(finish).toBeVisible();
      expect(server.s.finishCalls).toEqual(['POST', 'DELETE']);
      expect(errors).toEqual([]);
      await context.close();
    });
  });
}
