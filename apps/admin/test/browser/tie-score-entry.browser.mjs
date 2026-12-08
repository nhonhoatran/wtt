// W7 team ties in the admin: the tie drawer (line-ups, rubbers in order, the deciding rubber), umpire view, phone width,
// team standings and the printed tie sheet. Real routes; Playwright routes stand in for the HTTP server only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawer, harness, noOverflow, shot, useHarness } from './phone-score-entry-support.mjs';
import { expect } from './request-foundation-support.mjs';
import { confirmRubber, FULL_LINEUP, g, openTie, pick, rubberRow, saveLineup, tieState, typeGames, VERSION_CONFLICT, won } from './tie-score-entry-support.mjs';

useHarness();
const LINEUP_ALERT = 'Nhập thứ tự thi đấu của hai đội trước khi nhập tỷ số';
const decided = () => tieState({ version: 6, status: 'LIVE', lineup: FULL_LINEUP, rubbers: { 1: won(1, [g(11, 5), g(11, 5), g(11, 5)]), 2: won(2, [g(5, 11), g(5, 11), g(5, 11)]), 3: won(1, [g(11, 9), g(11, 9), g(11, 9)]) } });

test('a tie opens the tie body: the line-up alert first, then each side saves its order with the tie version', { timeout: 90_000 }, async () => {
  const { page, context, server } = await openTie(1280);
  try {
    await expect(drawer(page).getByText(LINEUP_ALERT)).toBeVisible();
    await expect(drawer(page).getByText('Tính theo số trận thắng')).toBeVisible();
    await expect(drawer(page).getByText('Tự động tính theo các ván hợp lệ')).toHaveCount(0);
    // A rubber that cannot be scored yet and has not started has nothing to show: no button.
    await expect(rubberRow(page, 1).getByRole('button')).toHaveCount(0);
    for (const [slot, name] of [['A', 'An'], ['B', 'Bảo'], ['C', 'Cường']]) await pick(page, `${slot} · CLB Hà Nội`, name);
    await saveLineup(page, 0);
    await expect(page.getByText('Đã lưu thứ tự thi đấu')).toBeVisible();
    assert.deepEqual(server.writes[0], { kind: 'lineup', number: null, body: { side: 1, slots: { A: 'a1', B: 'a2', C: 'a3' }, expectedVersion: 3 } });
    for (const [slot, name] of [['X', 'Xuân'], ['Y', 'Yên'], ['Z', 'Zũng']]) await pick(page, `${slot} · CLB Sài Gòn`, name);
    await saveLineup(page, 1);
    await expect.poll(() => server.writes[1]?.body).toEqual({ side: 2, slots: { X: 'b1', Y: 'b2', Z: 'b3' }, expectedVersion: 4 });
    await expect(drawer(page).getByText(LINEUP_ALERT)).toHaveCount(0);
    await expect(rubberRow(page, 1).getByRole('button', { name: 'Nhập' })).toBeVisible();
    await expect(rubberRow(page, 2).getByRole('button')).toHaveCount(0);
    assert.deepEqual(server.errors, []);
  } finally {
    await context.close();
  }
});

test('"Nhập" on rubber 1 shows the games grid; "Chốt trận 1" confirms it and the drawer moves on to rubber 2', { timeout: 90_000 }, async () => {
  const { page, context, server } = await openTie(1280, { state: tieState({ lineup: FULL_LINEUP }) });
  try {
    await rubberRow(page, 1).getByRole('button', { name: 'Nhập' }).click();
    await expect(drawer(page).getByText('Trận 1 · An – Xuân')).toBeVisible();
    await typeGames(page, [[11, 5], [11, 6], [11, 7]]);
    await expect(drawer(page).getByText('Người thắng: An')).toBeVisible();
    await confirmRubber(page, 1);
    await expect(page.getByText('Đã chốt trận 1')).toBeVisible();
    assert.deepEqual(server.writes.at(-1), { kind: 'rubber', number: 1, body: { games: [g(11, 5), g(11, 6), g(11, 7)], resultType: 'NORMAL', confirm: true, expectedVersion: 3 } });
    await expect(drawer(page).getByText('Trận 2 · Bảo – Yên')).toBeVisible();
    await expect(rubberRow(page, 1)).toContainText('Đã chốt');
    await expect(rubberRow(page, 1)).toContainText('3–0');
    await expect(drawer(page).locator('[aria-live="polite"]').first()).toHaveText('1 – 0');
    assert.deepEqual(server.errors, []);
  } finally {
    await context.close();
  }
});

test('the deciding rubber closes the tie with its score; the rubber left over reads "Không thi đấu" with no button', { timeout: 90_000 }, async () => {
  const { page, context, server } = await openTie(1280, { state: decided() });
  try {
    await rubberRow(page, 4).getByRole('button', { name: 'Nhập' }).click();
    await typeGames(page, [[11, 3], [11, 4], [11, 5]]);
    await confirmRubber(page, 4);
    await expect(page.getByText('Đã chốt trận đồng đội 3–1')).toBeVisible();
    assert.equal(server.state.status, 'OFFICIAL');
    await page.getByRole('button', { name: 'Xem' }).first().click();
    await expect(rubberRow(page, 5)).toContainText('Không thi đấu');
    await expect(rubberRow(page, 5).getByRole('button')).toHaveCount(0);
    await expect(drawer(page).getByRole('button', { name: 'Nhập' })).toHaveCount(0);
    await expect(drawer(page).getByRole('combobox', { name: 'A · CLB Hà Nội' })).toHaveCount(0);
    await rubberRow(page, 1).getByRole('button', { name: 'Xem' }).click();
    await expect(drawer(page).getByText('Người thắng: An (3–0)')).toBeVisible();
    await expect(drawer(page).getByText('Ván 1: 11–5')).toBeVisible();
    // A finished rubber has no score inputs (the desk's stream-link box in the header is not a score field).
    await expect(drawer(page).locator('input[aria-label^="Ván"]')).toHaveCount(0);
    assert.deepEqual(server.errors, []);
  } finally {
    await context.close();
  }
});

test('refusals: a locked slot shows the API sentence; a version conflict offers "Tải lại"', { timeout: 90_000 }, async () => {
  let answer = { status: 409, json: { error: { code: 'LINEUP_SLOT_LOCKED', message: 'Vị trí A đã thi đấu, không đổi VĐV được', fields: { 'slots.A': 'Đã thi đấu' } } } };
  const { page, context } = await openTie(1280, { override: () => answer });
  try {
    await pick(page, 'A · CLB Hà Nội', 'Duy');
    await saveLineup(page, 0);
    await expect(page.getByText('Vị trí A đã thi đấu, không đổi VĐV được')).toBeVisible();
    answer = VERSION_CONFLICT;
    await saveLineup(page, 0);
    await expect(drawer(page).getByText('Trận vừa được cập nhật bởi người khác')).toBeVisible();
    await expect(drawer(page).getByRole('button', { name: 'Tải lại' })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('an umpire on another umpire\'s tie sees the orders and rubbers as text, with no way to enter', { timeout: 90_000 }, async () => {
  const state = tieState({ lineup: FULL_LINEUP, canEnter: false, umpire: { id: 'u-minh', name: 'Minh', source: 'MATCH' } });
  const { page, context, server } = await openTie(1280, { role: 'UMPIRE', state });
  try {
    await expect(drawer(page).getByText('Trận này do Minh làm trọng tài; bạn chỉ xem được.')).toBeVisible();
    await expect(drawer(page).getByRole('combobox', { name: /CLB/ })).toHaveCount(0);
    await expect(drawer(page).getByRole('button', { name: 'Lưu thứ tự thi đấu' })).toHaveCount(0);
    await expect(drawer(page).getByText('Cường', { exact: true }).first()).toBeVisible();
    await expect(drawer(page).getByRole('button', { name: 'Nhập' })).toHaveCount(0);
    await expect(drawer(page).getByRole('button', { name: 'Cả đội không đấu đủ…' })).toHaveCount(0);
    assert.deepEqual(server.writes, []);
  } finally {
    await context.close();
  }
});

test('on a 390 px phone the line-ups and a rubber can be entered without sideways scrolling', { timeout: 90_000 }, async () => {
  const { page, context, server } = await openTie(390);
  try {
    for (const [slot, name] of [['A', 'An'], ['B', 'Bảo'], ['C', 'Cường']]) await pick(page, `${slot} · CLB Hà Nội`, name);
    await saveLineup(page, 0);
    for (const [slot, name] of [['X', 'Xuân'], ['Y', 'Yên'], ['Z', 'Zũng']]) await pick(page, `${slot} · CLB Sài Gòn`, name);
    await saveLineup(page, 1);
    await rubberRow(page, 1).getByRole('button', { name: 'Nhập' }).click();
    await typeGames(page, [[11, 5], [11, 6], [11, 7]]);
    await confirmRubber(page, 1);
    await expect(page.getByText('Đã chốt trận 1')).toBeVisible();
    assert.equal(await noOverflow(page), true);
    await shot(page, 'tie-phone-390');
    assert.equal(server.writes.length, 3);
    assert.deepEqual(server.errors, []);
  } finally {
    await context.close();
  }
});

test('a team group card titles the name column "Đội" and adds "Trận con"; a singles card keeps "VĐV" without it', { timeout: 60_000 }, async () => {
  const page = await harness.browser.newPage({ viewport: { width: 1280, height: 900 } });
  try {
    await page.goto(`${harness.origin}/test/browser/tie-score-entry.html`);
    await expect(page.getByRole('columnheader', { name: 'Đội', exact: true })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Trận con', exact: true })).toBeVisible();
    const headers = await page.getByRole('columnheader').allTextContents();
    assert.equal(headers.indexOf('Trận con'), headers.indexOf('Thắng-Thua') + 1);
    await expect(page.getByRole('row').filter({ hasText: 'CLB Hà Nội' })).toContainText('6-2');
    await page.goto(`${harness.origin}/test/browser/tie-score-entry.html?kind=SINGLES`);
    await expect(page.getByRole('columnheader', { name: 'VĐV', exact: true })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Trận con', exact: true })).toHaveCount(0);
  } finally {
    await page.close();
  }
});

test('a printed tie sheet has one row per rubber with blank games and the order line; a singles sheet is unchanged', { timeout: 60_000 }, async () => {
  const { page, context, server } = await openTie(1280, { url: '/events/e1/print/match-sheets?sessionId=ss1' });
  try {
    const tie = page.locator('section').filter({ hasText: 'Trận #7' });
    await expect(tie.getByText('Thứ tự thi đấu: A ____ B ____ C ____ / X ____ Y ____ Z ____')).toBeVisible();
    await expect(tie.getByRole('row')).toHaveCount(6);
    await expect(tie.getByRole('row').nth(4)).toContainText('Trận 4A – Y');
    for (const header of ['Trận', 'Thứ tự', 'Ván 1', 'Ván 5', 'Thắng']) await expect(tie.getByRole('columnheader', { name: header, exact: true })).toBeVisible();
    // The half-page sheet clips what does not fit: the grid, the notes and the signature line all fit.
    assert.equal(await tie.evaluate((el) => el.scrollHeight <= el.clientHeight), true);
    const singles = page.locator('section').filter({ hasText: 'Trận #8' });
    await expect(singles.getByRole('columnheader', { name: 'An Nguyễn' })).toBeVisible();
    await expect(singles.getByText(/Thứ tự thi đấu/)).toHaveCount(0);
    assert.deepEqual(server.errors, []);
  } finally {
    await context.close();
  }
});
