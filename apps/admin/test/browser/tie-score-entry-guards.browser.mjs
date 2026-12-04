// W7 tie drawer guards: unsaved rubber scores (drawer close, switching rubbers), an untouched rubber, the abandon modal on a
// version conflict, a free-doubles pair not picked yet (4 singles 1 doubles), API refusals and closing a reopened tie again.
// Real routes; Playwright routes stand in for the HTTP server only (tie-score-entry-support.mjs).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cell, drawer, useHarness } from './phone-score-entry-support.mjs';
import { expect } from './request-foundation-support.mjs';
import { confirmRubber, FULL_LINEUP, g, openTie, pick, refusal, rubberRow, saveLineup, TIE_DECIDED, tieState, typeGames, VERSION_CONFLICT, won } from './tie-score-entry-support.mjs';

useHarness();
const DISCARD = 'Bỏ tỷ số đang nhập?';
const dialog = (page, text) => page.getByRole('dialog').filter({ hasText: text });
const firstWon = () => ({ 1: won(1, [g(11, 5), g(11, 5), g(11, 5)]) });

test('an untouched rubber cannot be saved, and closing the drawer with a typed score names the tie\'s "Lưu"', { timeout: 90_000 }, async () => {
  const { page, context, server } = await openTie(1280, { state: tieState({ lineup: FULL_LINEUP }) });
  try {
    await rubberRow(page, 1).getByRole('button', { name: 'Nhập' }).click();
    await expect(drawer(page).getByRole('button', { name: 'Lưu', exact: true })).toBeDisabled();
    await cell(page, 0, 0).fill('11');
    await cell(page, 0, 1).fill('5');
    await expect(drawer(page).getByRole('button', { name: 'Lưu', exact: true })).toBeEnabled();
    await page.locator('.ant-drawer-close').click();
    await expect(dialog(page, DISCARD).getByText('Bấm "Lưu" trước nếu muốn giữ lại.')).toBeVisible();
    assert.deepEqual(server.writes, []);
  } finally {
    await context.close();
  }
});

test('leaving with an unsaved line-up names its save button; whole-team abandon is distinct from a rubber abandon', { timeout: 90_000 }, async () => {
  const { page, context, server } = await openTie(1280);
  try {
    await expect(drawer(page).getByRole('button', { name: 'Cả đội không đấu đủ…' })).toBeVisible();
    await pick(page, 'A · CLB Hà Nội', 'An');
    await page.locator('.ant-drawer-close').click();
    await expect(dialog(page, DISCARD).getByText('Bấm "Lưu thứ tự thi đấu" trước nếu muốn giữ lại.')).toBeVisible();
    assert.deepEqual(server.writes, []);
  } finally {
    await context.close();
  }
});

test('a background refresh preserves unsaved line-up picks until the desk explicitly reloads', { timeout: 90_000 }, async () => {
  const { page, context, server } = await openTie(1280, { state: tieState({ lineup: FULL_LINEUP }) });
  try {
    const slotA = drawer(page).getByRole('combobox', { name: 'A · CLB Hà Nội' });
    await pick(page, 'A · CLB Hà Nội', 'Duy');
    server.state.lineup = { ...FULL_LINEUP, side1: { ...FULL_LINEUP.side1, B: 'a4' } };
    server.state.version += 1;
    const response = page.waitForResponse((item) => item.request().method() === 'GET' && new URL(item.url()).pathname.endsWith('/admin/matches/t1'));
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
    await response;
    const selected = () => slotA.evaluate((element) => element.closest('.ant-select')?.querySelector('.ant-select-selection-item')?.textContent?.trim());
    await expect.poll(selected).toBe('Duy');
    await expect(drawer(page).getByRole('button', { name: 'Lưu thứ tự thi đấu' }).first()).toBeEnabled();
    await drawer(page).getByRole('button', { name: 'Lưu thứ tự thi đấu' }).first().click();
    await expect(drawer(page).getByText('Trận vừa được cập nhật bởi người khác')).toBeVisible();
    await drawer(page).getByRole('button', { name: 'Tải lại' }).click();
    await expect.poll(selected).toBe('An');
  } finally {
    await context.close();
  }
});

test('switching rubbers keeps an unsaved line-up pick without a misleading discard prompt', { timeout: 90_000 }, async () => {
  const rubbers = { ...firstWon(), 2: { status: 'LIVE', resultType: null, winnerSide: null, games1: null, games2: null, games: [g(8, 5)] } };
  const { page, context } = await openTie(1280, { state: tieState({ status: 'LIVE', version: 5, lineup: FULL_LINEUP, rubbers }) });
  try {
    await pick(page, 'C · CLB Hà Nội', 'Duy');
    await rubberRow(page, 1).getByRole('button', { name: 'Nhập' }).click();
    await expect(page.getByRole('dialog').filter({ hasText: DISCARD })).toHaveCount(0);
    await expect(drawer(page).getByRole('combobox', { name: 'C · CLB Hà Nội' })).toHaveCount(1);
    await expect.poll(() => drawer(page).getByRole('combobox', { name: 'C · CLB Hà Nội' }).evaluate((element) => element.closest('.ant-select')?.querySelector('.ant-select-selection-item')?.textContent?.trim())).toBe('Duy');
  } finally {
    await context.close();
  }
});

test('entering a rubber moves keyboard focus to its title and scrolls it into view on a phone', { timeout: 90_000 }, async () => {
  const { page, context } = await openTie(390, { state: tieState({ lineup: FULL_LINEUP }) });
  try {
    await rubberRow(page, 1).getByRole('button', { name: 'Nhập' }).click();
    const title = drawer(page).locator('#tie-rubber-score-title');
    await expect(title).toBeVisible();
    await expect(title).toBeFocused();
    await expect(title).toBeInViewport();
  } finally {
    await context.close();
  }
});

test('opening another rubber with typed games asks first; "Hủy" keeps them, confirming moves on', { timeout: 90_000 }, async () => {
  const { page, context } = await openTie(1280, { state: tieState({ status: 'LIVE', version: 5, lineup: FULL_LINEUP, rubbers: firstWon() }) });
  try {
    await rubberRow(page, 2).getByRole('button', { name: 'Nhập' }).click();
    await typeGames(page, [[9, 11]]);
    // An admin holds the amend right, so the official rubber 1 offers "Nhập" (re-confirm).
    await rubberRow(page, 1).getByRole('button', { name: 'Nhập' }).click();
    await dialog(page, DISCARD).getByRole('button', { name: 'Hủy' }).click();
    await expect(drawer(page).getByText('Trận 2 · Bảo – Yên')).toBeVisible();
    await expect(cell(page, 0, 0)).toHaveValue('9');
    await rubberRow(page, 1).getByRole('button', { name: 'Nhập' }).click();
    await dialog(page, DISCARD).getByRole('button', { name: 'Bỏ và chuyển trận' }).click();
    await expect(drawer(page).getByText('Trận 1 · An – Xuân')).toBeVisible();
    await expect(cell(page, 0, 0)).toHaveValue('11');
  } finally {
    await context.close();
  }
});

test('a version conflict on a rubber abandon shows inside the modal, and "Tải lại" reloads the tie', { timeout: 90_000 }, async () => {
  const { page, context, server } = await openTie(1280, { state: tieState({ lineup: FULL_LINEUP }), override: () => VERSION_CONFLICT });
  try {
    await rubberRow(page, 1).getByRole('button', { name: 'Nhập' }).click();
    await drawer(page).getByRole('button', { name: 'Trận không đấu đủ…' }).click();
    const modal = dialog(page, 'Bên thắng');
    await modal.getByText('An', { exact: true }).click();
    await modal.getByRole('button', { name: 'Chốt kết quả' }).click();
    await expect(modal.getByText('Trận vừa được cập nhật bởi người khác')).toBeVisible();
    await modal.getByRole('button', { name: 'Tải lại' }).click();
    await expect(modal).toHaveCount(0);
    assert.equal(server.writes.at(-1).body.resultType, 'WALKOVER');
  } finally {
    await context.close();
  }
});

test('4 singles 1 doubles: the doubles rubber waits for both pairs, and the selects leave out players already placed', { timeout: 90_000 }, async () => {
  const lineup = { side1: { A: 'a1', B: 'a2' }, side2: { X: 'b1', Y: 'b2' } };
  const state = tieState({ format: 'FOUR_SINGLES_ONE_DOUBLES', status: 'LIVE', version: 5, lineup, rubbers: { ...firstWon(), 2: won(2, [g(5, 11), g(5, 11), g(5, 11)]) } });
  const { page, context, server } = await openTie(1280, { state });
  try {
    await expect(drawer(page).getByText('Chọn cặp đôi (Đôi 1, Đôi 2) của hai đội trước trận 3')).toBeVisible();
    await expect(rubberRow(page, 3)).toContainText('Đôi');
    await expect(rubberRow(page, 3).getByRole('button')).toHaveCount(0);
    await pick(page, 'Đôi 1 · CLB Hà Nội', 'Cường');
    await drawer(page).getByRole('combobox', { name: 'Đôi 2 · CLB Hà Nội' }).click();
    const open = page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)').last();
    await expect(open.locator('.ant-select-item-option[title="Duy"]')).toBeVisible();
    await expect(open.locator('.ant-select-item-option[title="Cường"]')).toHaveCount(0);
    await open.locator('.ant-select-item-option[title="Duy"]').click();
    await saveLineup(page, 0);
    await expect.poll(() => server.writes[0]?.body.slots).toEqual({ A: 'a1', B: 'a2', D1: 'a3', D2: 'a4' });
    await pick(page, 'Đôi 1 · CLB Sài Gòn', 'Zũng');
    await pick(page, 'Đôi 2 · CLB Sài Gòn', 'Vĩnh');
    await saveLineup(page, 1);
    await expect(drawer(page).getByText(/Chọn cặp đôi/)).toHaveCount(0);
    await expect(rubberRow(page, 3).getByRole('button', { name: 'Nhập' })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('API refusals show the API sentence: RUBBER_OUT_OF_ORDER, then TIE_DECIDED', { timeout: 90_000 }, async () => {
  const answers = [refusal('RUBBER_OUT_OF_ORDER', 'Chốt trận con 1 trước'), TIE_DECIDED];
  const { page, context } = await openTie(1280, { state: tieState({ lineup: FULL_LINEUP }), override: () => answers.shift() });
  try {
    await rubberRow(page, 1).getByRole('button', { name: 'Nhập' }).click();
    await typeGames(page, [[11, 5]]);
    await drawer(page).getByRole('button', { name: 'Lưu', exact: true }).click();
    await expect(page.getByText('Chốt trận con 1 trước')).toBeVisible();
    await drawer(page).getByRole('button', { name: 'Lưu', exact: true }).click();
    await expect(page.getByText('Trận đồng đội đã phân thắng thua. Mở lại trận để sửa')).toBeVisible();
  } finally {
    await context.close();
  }
});

test('a reopened tie still decided asks the desk to re-confirm a rubber, and that closes the tie again', { timeout: 90_000 }, async () => {
  const rubbers = { ...firstWon(), 2: won(1, [g(11, 7), g(11, 7), g(11, 7)]), 3: won(1, [g(11, 9), g(11, 9), g(11, 9)]) };
  const { page, context, server } = await openTie(1280, { state: tieState({ status: 'LIVE', version: 9, lineup: FULL_LINEUP, rubbers }) });
  try {
    await expect(drawer(page).getByText('Chốt lại một trận con để đóng trận đồng đội')).toBeVisible();
    await expect(rubberRow(page, 4)).toContainText('Không thi đấu');
    await rubberRow(page, 1).getByRole('button', { name: 'Nhập' }).click();
    await expect(drawer(page).getByRole('button', { name: 'Lưu', exact: true })).toHaveCount(0);
    await confirmRubber(page, 1);
    await expect(page.getByText('Đã chốt trận đồng đội 3–0')).toBeVisible();
    assert.equal(server.state.status, 'OFFICIAL');
  } finally {
    await context.close();
  }
});

test('an umpire never sees the re-confirm hint', { timeout: 60_000 }, async () => {
  const rubbers = { ...firstWon(), 2: won(1, [g(11, 7), g(11, 7), g(11, 7)]), 3: won(1, [g(11, 9), g(11, 9), g(11, 9)]) };
  const { page, context } = await openTie(1280, { role: 'UMPIRE', state: tieState({ status: 'LIVE', version: 9, lineup: FULL_LINEUP, rubbers }) });
  try {
    await expect(drawer(page).getByText('Tính theo số trận thắng')).toBeVisible();
    await expect(drawer(page).getByText('Chốt lại một trận con để đóng trận đồng đội')).toHaveCount(0);
    await expect(drawer(page).getByRole('button', { name: 'Nhập' })).toHaveCount(0);
  } finally {
    await context.close();
  }
});
