// Umpire of one match (W6): the drawer field for the chief referee, the amended line, the reopen rights, the desk umpire filter.
import { describe, it } from 'node:test';
import { expect } from './request-foundation-support.mjs';
import { detailOf, drawer, harness, useHarness } from './phone-score-entry-support.mjs';
import { choose, field, official, openAs, own } from './umpire-score-entry-support.mjs';

useHarness();

const blocking = [{ matchId: 'm9', matchNo: 9, side: 1, entryId: 'a', entryName: 'An Nguyễn', status: 'OFFICIAL', effect: 'RESET_RESULT', via: 'ADVANCE' }];
const amended = (patch) => official({ umpire: own, canEnter: true, amendedAt: '2026-12-01T08:10:00.000Z', amendedBy: { name: 'Hà' }, ...patch });

describe('chief referee', () => {
  it('assigns and clears the umpire of a match; the field, the info line and the placeholder follow the server copy', async () => {
    const details = { m1: detailOf({ umpire: { id: 'u-minh', name: 'Minh', source: 'TABLE' }, canEnter: true }) };
    const { page, context, server } = await openAs('CHIEF_REFEREE', 1280, { details });
    await expect(field(page)).toBeVisible();
    await expect(drawer(page).getByText('Theo bàn: Minh')).toBeVisible();
    await field(page).click();
    await choose(page, 'Lan · Trọng tài');
    await expect(page.getByText('Đã phân trọng tài')).toBeVisible();
    await expect.poll(() => server.writes.find((write) => write.action === 'umpire')?.body).toEqual({ userId: 'u-lan' });
    await expect(drawer(page).locator('.ant-select-selection-item')).toHaveText('Lan · Trọng tài');
    await expect(drawer(page).getByText(/Chưa xếp lịch · Trọng tài Lan · Thắng/)).toBeVisible();
    await drawer(page).locator('.ant-select').hover();
    await drawer(page).locator('.ant-select-clear').click();
    await expect.poll(() => server.writes.filter((write) => write.action === 'umpire').at(-1)?.body).toEqual({ userId: null });
    await expect(page.getByText('Đã trả về trọng tài của bàn')).toBeVisible();
    await expect(drawer(page).locator('.ant-select-selection-item')).toHaveCount(0);
    await expect(drawer(page).getByText('Chưa phân trọng tài')).toBeVisible();
    await expect(drawer(page).getByText(/Trọng tài Lan/)).toHaveCount(0);
    await context.close();
  });

  it('an official match hides the field, shows who amended it, and a blocked reopen has no force button or reason', async () => {
    const { page, context } = await openAs('CHIEF_REFEREE', 1280, { details: { m1: amended({}) }, preview: { affected: [], blocking } });
    await expect(field(page)).toHaveCount(0);
    await expect(drawer(page).getByText('Chốt lúc 14:05 bởi An')).toBeVisible();
    await expect(drawer(page).getByText('Sửa lúc 15:10 bởi Hà')).toBeVisible();
    await page.getByRole('button', { name: 'Mở lại' }).click();
    const modal = page.getByRole('dialog').filter({ hasText: 'Mở lại trận #1' });
    await expect(modal.getByText('Cần quản trị viên cưỡng chế mở lại để xóa các kết quả này.')).toBeVisible();
    await expect(modal.getByRole('button', { name: 'Cưỡng chế mở lại' })).toHaveCount(0);
    await expect(modal.getByText('Lý do')).toHaveCount(0);
    await context.close();
  });

  it('an admin still gets the force button and the reason on a blocked reopen', async () => {
    const { page, context } = await openAs('ADMIN', 1280, { details: { m1: amended({}) }, preview: { affected: [], blocking } });
    await page.getByRole('button', { name: 'Mở lại' }).click();
    const modal = page.getByRole('dialog').filter({ hasText: 'Mở lại trận #1' });
    await expect(modal.getByRole('button', { name: 'Cưỡng chế mở lại' })).toBeVisible();
    await expect(modal.getByText('Lý do')).toBeVisible();
    await context.close();
  });
});

describe('desk umpire filter', () => {
  for (const width of [390, 1280]) {
    it(`results operator filters by umpire and gets no field in the drawer at ${width}px`, async () => {
      const { page, context, server } = await openAs('RESULTS_OPERATOR', width, { url: '/results?event=e1' });
      if (width < 600) await page.getByRole('button', { name: /Bộ lọc/ }).click();
      const filter = page.getByRole('combobox', { name: 'Trọng tài' });
      await expect(filter).toBeVisible();
      await expect(page.getByText('Tất cả trọng tài')).toBeVisible();
      await filter.click();
      await choose(page, 'Minh');
      await expect.poll(() => server.listUrls.at(-1)?.get('filter[umpireId]')).toBe('u-minh');
      await page.goto(`${harness.origin}/results?event=e1&match=m1`);
      await expect(drawer(page).getByRole('heading', { name: 'Trận #1' })).toBeVisible();
      await expect(field(page)).toHaveCount(0);
      await context.close();
    });
  }
});
