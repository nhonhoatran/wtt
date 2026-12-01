// Phone score entry: newer copies, the 409 conflict panel and the official by/at line.
import { describe, it } from 'node:test';
import { expect } from './request-foundation-support.mjs';
import { cell, confirmResult, detailOf, drawer, fmt, game, noOverflow, open, refocus, shot, strictWrites, taps, type, typeGameInto, useHarness } from './phone-score-entry-support.mjs';

useHarness();

for (const width of [360, 390]) {
  describe(`conflict handling at ${width}px`, () => {
    it('auto-advance saves the finished game, then a newer copy: no false self-conflict, banner only over a real difference', async () => {
      const { page, context, server } = await open(width, { detail: detailOf({ status: 'LIVE', format: fmt(3) }) });
      await cell(page, 0, 0).click();
      await typeGameInto(page, 0, '11', '5');
      await expect.poll(() => server.writes.filter((w) => w.action === 'save-progress').length).toBe(1);
      await expect(page.getByText('Đã lưu tạm')).toBeVisible();
      const readsBefore = server.reads;
      await refocus(page);
      await expect.poll(() => server.reads).toBeGreaterThan(readsBefore);
      await expect(page.getByText(/Trận đã đổi trên máy khác|Trận vừa được cập nhật bởi người khác/)).toHaveCount(0);
      await type(page, '7');
      server.detail = { ...server.detail, version: server.detail.version + 2, games: [game(1, 11, 5), game(2, 3, 11)] };
      await refocus(page);
      await expect(page.getByText('Trận đã đổi trên máy khác')).toBeVisible();
      await expect(cell(page, 1, 0)).toHaveValue('7');
      await page.getByRole('button', { name: 'Tải lại' }).click();
      await expect(cell(page, 1, 0)).toHaveValue('3');
      expect(server.writes.map((w) => w.action)).toEqual(['save-progress']);
      await context.close();
    });

    it('a 409 against an official copy shows the saved and typed lines; Sửa theo bản của tôi opens amend prefilled', async () => {
      const official = detailOf({ status: 'OFFICIAL', version: 6, format: fmt(3), resultType: 'NORMAL', winnerSide: 1, games1: 2, games2: 0, games: [game(1, 11, 9), game(2, 11, 7)], officialAt: '2026-12-01T07:05:00.000Z', officialBy: { name: 'Trọng tài B' } });
      const { page, context, server } = await open(width, {
        detail: detailOf({ status: 'LIVE', format: fmt(3) }),
        write: (_action, _body, state) => {
          state.detail = official;
          return { status: 409, json: { error: { code: 'MATCH_VERSION_CONFLICT', message: 'conflict' } } };
        },
      });
      await cell(page, 0, 0).click();
      await typeGameInto(page, 0, '11', '3');
      await expect(page.getByText('Đã lưu: 2–0 (11–9, 11–7) · Trọng tài B 14:05')).toBeVisible();
      await expect(page.getByText('Bạn nhập: 11–3')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Giữ bản đã lưu' })).toBeVisible();
      await shot(page, `${width}-conflict-panel`);
      await page.getByRole('button', { name: 'Sửa theo bản của tôi' }).click();
      const modal = page.getByRole('dialog').filter({ hasText: 'Sửa tỷ số trận #1' });
      await expect(modal).toBeVisible();
      await expect(modal.getByRole('textbox', { name: 'Ván 1: điểm An Nguyễn' })).toHaveValue('11');
      await expect(modal.getByRole('textbox', { name: 'Ván 1: điểm Bình Trần' })).toHaveValue('3');
      await expect(modal.getByRole('textbox', { name: 'Ván 2: điểm An Nguyễn' })).toHaveValue('');
      expect(server.errors).toEqual([]);
      await context.close();
    });

    it('an official match says who confirmed it and when', async () => {
      const official = detailOf({ status: 'OFFICIAL', format: fmt(3), resultType: 'NORMAL', winnerSide: 1, games1: 2, games2: 0, games: [game(1, 11, 9), game(2, 11, 7)], officialAt: '2026-12-01T07:05:00.000Z', officialBy: { name: 'Trọng tài B' } });
      const { page, context } = await open(width, { detail: official });
      await expect(page.getByText('Chốt lúc 14:05 bởi Trọng tài B')).toBeVisible();
      await shot(page, `${width}-official-by`);
      await context.close();
    });


    it('a walkover copy that beat us names its result type and points to reopen, with no amend button', async () => {
      const walkover = detailOf({ status: 'OFFICIAL', version: 6, format: fmt(3), resultType: 'WALKOVER', winnerSide: 2, games1: 0, games2: 2, games: [], officialAt: '2026-12-01T07:05:00.000Z', officialBy: null });
      const { page, context } = await open(width, {
        detail: detailOf({ status: 'LIVE', format: fmt(3) }),
        write: (_action, _body, state) => {
          state.detail = walkover;
          return { status: 409, json: { error: { code: 'MATCH_VERSION_CONFLICT', message: 'conflict' } } };
        },
      });
      await cell(page, 0, 0).click();
      await typeGameInto(page, 0, '11', '3');
      await expect(page.getByText('Đã lưu: Không đến 0–2 · 14:05')).toBeVisible();
      await expect(page.getByText('Mở lại trận để sửa')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Giữ bản đã lưu' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Sửa theo bản của tôi' })).toHaveCount(0);
      await context.close();
    });
  });
}
