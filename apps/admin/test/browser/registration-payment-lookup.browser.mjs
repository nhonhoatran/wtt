// Code search while a lookup is in flight: no false miss, no stale code coming back, a visible busy state, re-login on a lost session.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pressUntil, relogin, signInButton } from './request-foundation-support.mjs';
import { TAB, expect, open, row, useHarness } from './registration-payment-inbox-support.mjs';

const harness = useHarness();
const miss = (page, code) => page.getByText(`Không có đăng ký nào có mã ${code}.`);
const history = (page) => page.evaluate(() => window.history.length);

test('a slow lookup shows its busy state and never acts on the previous answer', { timeout: 90_000 }, async () => {
  const { page, context, state } = await open(harness, 1440, TAB);
  try {
    state.lookupDelay = 1200;
    const search = page.getByPlaceholder('Tìm theo mã chuyển khoản');
    await expect(row(page, 'An Một')).toBeVisible();
    await search.fill('KMT222222');
    await search.press('Enter');
    await expect(page.locator('.ant-input-search .anticon-loading')).toBeVisible();
    await expect(miss(page, 'KMT222222')).toBeVisible();

    await search.fill('KMT9Z8Y7X');
    await search.press('Enter');
    await expect(page.locator('.ant-input-search .anticon-loading')).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByText(/^Không có đăng ký nào có mã/)).toHaveCount(0);
    await expect(row(page, 'Giang Sáu')).toBeVisible();
    await expect(page).toHaveURL(/subEvent=sub-2/);
    const afterHit = await history(page);

    await search.fill('KMT333333');
    await search.press('Enter');
    await page.waitForTimeout(500);
    assert.equal(await history(page), afterHit, 'a search after a hit adds no history entry');
    await expect(miss(page, 'KMT333333')).toBeVisible();
    assert.equal(await history(page), afterHit);

    await page.goBack();
    await expect(row(page, 'An Một')).toBeVisible();
    const since = state.lists.length;
    await search.fill('KMT444444');
    await search.press('Enter');
    await expect(miss(page, 'KMT444444')).toBeVisible();
    await expect(page).not.toHaveURL(/subEvent=sub-2/);
    await expect(search).toHaveValue('KMT444444');
    assert.deepEqual(state.lists.slice(since).filter((q) => q.get('filter[code]') === 'KMT9Z8Y7X'), [], 'Back then a search never asks for the old code again');
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});

test('clearing a found code with the cross, then searching, never brings the old code back', { timeout: 90_000 }, async () => {
  const { page, context, state } = await open(harness, 1440, TAB);
  try {
    state.lookupDelay = 1000;
    const search = page.getByPlaceholder('Tìm theo mã chuyển khoản');
    await expect(row(page, 'An Một')).toBeVisible();
    await search.fill('KMT7F3K9Q');
    await search.press('Enter');
    await expect(page.locator('.ant-input-search .anticon-loading')).toHaveCount(0, { timeout: 5000 });
    await expect.poll(() => state.lists.at(-1).get('filter[code]')).toBe('KMT7F3K9Q');
    await page.locator('.ant-input-search .ant-input-clear-icon').click();
    await expect(search).toHaveValue('');
    await expect(row(page, 'Bình Hai')).toBeVisible();
    const since = state.lists.length;
    await search.fill('KMT666666');
    await search.press('Enter');
    await page.waitForTimeout(500);
    await expect(search).toHaveValue('KMT666666');
    await expect(miss(page, 'KMT666666')).toBeVisible();
    assert.deepEqual(state.lists.slice(since).filter((q) => q.get('filter[code]') === 'KMT7F3K9Q'), []);
    assert.deepEqual(state.errors, []);
  } finally { await context.close(); }
});

test('a lookup that meets a lost session opens re-login, then resumes and finds the row', { timeout: 90_000 }, async () => {
  const { page, context, state } = await open(harness, 1440, TAB);
  try {
    await expect(row(page, 'An Một')).toBeVisible();
    state.lookupLost = true;
    const search = page.getByPlaceholder('Tìm theo mã chuyển khoản');
    await search.fill('KMT9Z8Y7X');
    await search.press('Enter');
    await expect(relogin(page)).toBeVisible();
    await expect(page.getByText('Không tìm được, thử lại')).toHaveCount(0);
    await relogin(page).getByLabel('Mật khẩu').fill('secret-pass');
    await pressUntil(signInButton(page), () => state.signIns > 0);
    await expect(row(page, 'Giang Sáu')).toBeVisible();
    await expect(page).toHaveURL(/subEvent=sub-2/);
    assert.deepEqual(state.errors.filter((text) => !/401/.test(text)), []);
  } finally { await context.close(); }
});
