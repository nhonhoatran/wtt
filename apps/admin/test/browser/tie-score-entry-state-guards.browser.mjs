// State transitions that must not lose partial scores or unsaved lineup picks.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cell, drawer, useHarness } from './phone-score-entry-support.mjs';
import { expect } from './request-foundation-support.mjs';
import { FULL_LINEUP, g, openTie, pick, rubberRow, saveLineup, tieState, won } from './tie-score-entry-support.mjs';

useHarness();

test('a partial first game cannot start a rubber or discard the one-sided score', { timeout: 90_000 }, async () => {
  const { page, context, server } = await openTie(1280, { state: tieState({ lineup: FULL_LINEUP }) });
  try {
    await rubberRow(page, 1).getByRole('button', { name: 'Nhập' }).click();
    await cell(page, 0, 0).fill('8');
    await expect(drawer(page).getByRole('button', { name: 'Lưu', exact: true })).toBeDisabled();
    await expect(drawer(page).getByRole('button', { name: 'Chốt trận 1' })).toBeDisabled();
    assert.deepEqual(server.writes, []);
    await cell(page, 0, 1).fill('5');
    await expect(drawer(page).getByRole('button', { name: 'Lưu', exact: true })).toBeEnabled();
    await drawer(page).getByRole('button', { name: 'Lưu', exact: true }).click();
    await expect.poll(() => server.writes[0]?.body.games).toEqual([{ score1: 8, score2: 5 }]);
  } finally {
    await context.close();
  }
});

test('an unsaved lineup must be saved before a scheduled rubber can lock its slots', { timeout: 90_000 }, async () => {
  const { page, context } = await openTie(1280, { state: tieState({ lineup: FULL_LINEUP }) });
  try {
    await pick(page, 'A · CLB Hà Nội', 'Duy');
    await expect(drawer(page).getByRole('alert')).toHaveCount(1);
    await expect(rubberRow(page, 1).getByRole('button', { name: 'Nhập' })).toHaveCount(0);
    await saveLineup(page, 0);
    await expect(rubberRow(page, 1).getByRole('button', { name: 'Nhập' })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('a remote rubber start reconciles an unsaved pick in a newly locked slot', { timeout: 90_000 }, async () => {
  const { page, context, server } = await openTie(1280, { state: tieState({ lineup: FULL_LINEUP }) });
  try {
    await pick(page, 'A · CLB Hà Nội', 'Duy');
    server.state.rubbers[1] = { status: 'LIVE', resultType: null, winnerSide: null, games1: null, games2: null, games: [g(8, 5)] };
    server.state.status = 'LIVE';
    server.state.version += 1;
    const response = page.waitForResponse((item) => item.request().method() === 'GET' && new URL(item.url()).pathname.endsWith('/admin/matches/t1'));
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
    await response;
    const slotA = drawer(page).getByText('A', { exact: true }).last();
    await expect(slotA.locator('..')).toContainText('An');
    await expect(drawer(page).getByRole('combobox', { name: 'A · CLB Hà Nội' })).toHaveCount(0);
    await expect(drawer(page).getByRole('button', { name: 'Lưu thứ tự thi đấu' }).first()).toBeDisabled();
  } finally {
    await context.close();
  }
});

test('a remote decision keeps an unsaved score visible and guarded until reload', { timeout: 90_000 }, async () => {
  const state = tieState({ status: 'LIVE', lineup: FULL_LINEUP, rubbers: {
    1: won(2, [g(5, 11), g(5, 11), g(5, 11)]),
    2: { status: 'LIVE', resultType: null, winnerSide: null, games1: null, games2: null, games: [g(11, 5)] },
  } });
  const { page, context, server } = await openTie(1280, { state });
  try {
    await cell(page, 0, 0).fill('8');
    server.state.rubbers[2] = won(1, [g(11, 5), g(11, 7), g(11, 8)]);
    server.state.rubbers[3] = won(1, [g(11, 5), g(11, 7), g(11, 8)]);
    server.state.rubbers[4] = won(1, [g(11, 5), g(11, 7), g(11, 8)]);
    server.state.status = 'OFFICIAL';
    server.state.version += 1;
    const response = page.waitForResponse((item) => item.request().method() === 'GET' && new URL(item.url()).pathname.endsWith('/admin/matches/t1'));
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
    await response;
    const notice = drawer(page).getByRole('alert');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('8');
    await page.locator('.ant-drawer-close').click();
    await expect(page.locator('.ant-modal[role="dialog"]')).toBeVisible();
    await page.locator('.ant-modal .ant-btn-default').click();
    await notice.locator("button").click();
    await expect(drawer(page).getByRole('alert')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
