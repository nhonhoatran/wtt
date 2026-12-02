// Umpire score entry (W6): own and foreign matches, abandon rules, the next match from the scoped list. API mocked on its real shapes.
import { describe, it } from 'node:test';
import { expect } from './request-foundation-support.mjs';
import { cell, confirmResult, detailOf, drawer, fmt, game, refocus, typeGameInto, useHarness } from './phone-score-entry-support.mjs';
import { NOT_MINE, field, official, openAs, own } from './umpire-score-entry-support.mjs';

useHarness();

const minh = { id: 'u-minh', name: 'Minh', source: 'MATCH' };
const abandon = (page) => page.getByRole('button', { name: 'Trận không đấu đủ…' });

for (const width of [390, 1280]) {
  describe(`umpire at ${width}px`, () => {
    it('lands on score entry; the list asks for no umpire filter; an empty list says nothing is assigned', async () => {
      const { page, context, server } = await openAs('UMPIRE', width, { details: {}, url: '/' });
      await expect(page.getByRole('heading', { name: 'Nhập tỷ số' })).toBeVisible();
      await expect(page.getByText('Chưa có trận nào được phân cho bạn')).toBeVisible();
      expect(server.listUrls.length).toBeGreaterThan(0);
      expect(server.listUrls.every((params) => !params.has('filter[umpireId]'))).toBe(true);
      await expect(page.getByRole('combobox', { name: 'Trọng tài' })).toHaveCount(0);
      await context.close();
    });

    it('a search with nothing found does not claim nothing is assigned', async () => {
      const { page, context } = await openAs('UMPIRE', width, { details: {}, url: '/' });
      await expect(page.getByText('Chưa có trận nào được phân cho bạn')).toBeVisible();
      await page.getByPlaceholder('Tên VĐV hoặc số trận').fill('xyz');
      await expect(page.getByText('Không có trận nào cần bạn nhập')).toBeVisible();
      await context.close();
    });

    it('own match: start and confirm are offered, the umpire is named but not editable, no abandon before play', async () => {
      const { page, context } = await openAs('UMPIRE', width);
      await expect(drawer(page).getByText(/Trọng tài Lan/)).toBeVisible();
      await expect(field(page)).toHaveCount(0);
      await expect(drawer(page).getByRole('button', { name: 'Bắt đầu' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Xác nhận kết quả' })).toBeVisible();
      await expect(abandon(page)).toHaveCount(0);
      await context.close();
    });

    it('a live match without a played point offers only the retired type and says it needs play', async () => {
      const { page, context } = await openAs('UMPIRE', width, { details: { m1: detailOf({ status: 'LIVE', umpire: own, canEnter: true }) } });
      await abandon(page).click();
      const modal = page.getByRole('dialog').filter({ hasText: 'Chỉ ghi bỏ cuộc khi trận đã đấu.' });
      await expect(modal.getByText('Bỏ cuộc giữa trận').first()).toBeVisible();
      await expect(modal.getByRole('radio', { name: 'Bỏ cuộc giữa trận' })).toBeChecked();
      await expect(modal.getByRole('radio', { name: 'Không đến' })).toHaveCount(0);
      await expect(modal.getByRole('radio', { name: 'Truất quyền thi đấu' })).toHaveCount(0);
      await expect(modal.getByRole('button', { name: 'Chốt kết quả' })).toBeDisabled();
      await context.close();
    });

    it('a live match with a played point does not show the needs-play reason', async () => {
      const live = detailOf({ status: 'LIVE', umpire: own, canEnter: true, games: [game(1, 5, 3)] });
      const { page, context } = await openAs('UMPIRE', width, { details: { m1: live } });
      await abandon(page).click();
      await expect(page.getByRole('dialog').filter({ hasText: 'Bên thắng' })).toBeVisible();
      await expect(page.getByText('Chỉ ghi bỏ cuộc khi trận đã đấu.')).toHaveCount(0);
      await context.close();
    });

    it('an official match offers no amend and no reopen', async () => {
      const { page, context } = await openAs('UMPIRE', width, { details: { m1: official({ umpire: own, canEnter: true }) } });
      await expect(drawer(page).getByText('Chốt lúc 14:05 bởi An')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Sửa tỷ số' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Mở lại' })).toHaveCount(0);
      await context.close();
    });

    it("another umpire's match is read only with the info alert", async () => {
      const { page, context } = await openAs('UMPIRE', width, { details: { m1: detailOf({ status: 'LIVE', umpire: minh, canEnter: false }) } });
      await expect(drawer(page).getByText('Trận này do Minh làm trọng tài; bạn chỉ xem được.')).toBeVisible();
      await expect(cell(page, 0, 0)).toBeDisabled();
      for (const name of ['Bắt đầu', 'Xác nhận kết quả', 'Hủy bắt đầu', 'Lưu nháp']) await expect(page.getByRole('button', { name })).toHaveCount(0);
      await expect(abandon(page)).toHaveCount(0);
      await context.close();
    });

    it('a match reassigned while the drawer is open turns read only at the same version', async () => {
      const { page, context, server } = await openAs('UMPIRE', width, { details: { m1: detailOf({ status: 'LIVE', umpire: own, canEnter: true }) } });
      await expect(cell(page, 0, 0)).toBeEnabled();
      await expect(page.getByRole('button', { name: 'Xác nhận kết quả' })).toBeVisible();
      server.details.m1 = { ...server.details.m1, umpire: minh, canEnter: false };
      await refocus(page);
      await expect(drawer(page).getByText('Trận này do Minh làm trọng tài; bạn chỉ xem được.')).toBeVisible();
      await expect(cell(page, 0, 0)).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Xác nhận kết quả' })).toHaveCount(0);
      await expect(abandon(page)).toHaveCount(0);
      await context.close();
    });

    it('a match nobody umpires says it is not assigned to the viewer', async () => {
      const { page, context } = await openAs('UMPIRE', width, { details: { m1: detailOf({ umpire: null, canEnter: false }) } });
      await expect(drawer(page).getByText('Trận này chưa được phân cho bạn; bạn chỉ xem được.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Bắt đầu' })).toHaveCount(0);
      await context.close();
    });
  });
}

describe('umpire flows', () => {
  it('after a confirm the next match opened comes from the scoped list only', async () => {
    const details = { m1: detailOf({ id: 'm1', status: 'LIVE', format: fmt(3), umpire: own, canEnter: true }), m2: detailOf({ id: 'm2', matchNo: 2, umpire: own, canEnter: true }), m3: detailOf({ id: 'm3', matchNo: 3, umpire: null, canEnter: false }) };
    const { page, context, server } = await openAs('UMPIRE', 390, { details, list: ['m1', 'm2'] });
    await cell(page, 0, 0).click();
    await typeGameInto(page, 0, '11', '5');
    await typeGameInto(page, 1, '11', '7');
    await confirmResult(page);
    await expect(drawer(page).getByRole('heading', { name: 'Trận #2' })).toBeVisible();
    expect(server.writes.some((write) => write.id === 'm3')).toBe(false);
    await context.close();
  });

  it('a 403 MATCH_NOT_ASSIGNED on confirm shows the reason and the typed games survive a reload', async () => {
    const { page, context, server } = await openAs('UMPIRE', 390, { details: { m1: detailOf({ status: 'LIVE', format: fmt(3), umpire: own, canEnter: true }) }, write: (action) => (action === 'confirm' ? NOT_MINE : undefined) });
    await cell(page, 0, 0).click();
    await typeGameInto(page, 0, '11', '5');
    await typeGameInto(page, 1, '11', '7');
    await confirmResult(page);
    await expect(drawer(page).getByText('Trận này không được phân cho bạn')).toBeVisible();
    // The draft is written by an effect after the render: reloading before it lands loses it.
    await expect.poll(() => page.evaluate(() => localStorage.getItem('kamito.admin.results.draft.m1'))).toContain('"b":"7"');
    await page.reload();
    const prompt = page.getByRole('dialog').filter({ hasText: 'Khôi phục tỷ số đang nhập?' });
    await expect(prompt).toContainText('Tỷ số đã nhập trên máy này: 11–5, 11–7.');
    await prompt.getByRole('button', { name: 'Khôi phục' }).click();
    await expect(cell(page, 1, 1)).toHaveValue('7');
    expect(server.writes.filter((write) => write.action === 'confirm')).toHaveLength(1);
    await context.close();
  });
});
