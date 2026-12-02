// W6 officials: the board follows another device's assignment, a stale "Phân" never overwrites it, and a failed lookup shows an error with retry.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OFFICIALS, assign, dialog, lane, open as openPage } from './officials-assignment-support.mjs';
import { expect, useHarness } from './request-foundation-support.mjs';

const harness = useHarness();
const open = (url, options) => openPage(harness, url, options);
const field = (page) => dialog(page).getByRole('combobox', { name: 'Trọng tài' });

test('the board re-reads the sessions every 15 s, so another device\'s umpire shows up', { timeout: 60_000 }, async () => {
  const { page, context, state } = await open('/events/e1', { clock: true });
  try {
    await expect(lane(page).getByText('Chưa phân trọng tài')).toBeVisible();
    state.umpire = OFFICIALS[0];
    await page.clock.runFor(15_000);
    await expect(lane(page).getByText('Trọng tài: Trọng tài An')).toBeVisible();
  } finally { await context.close(); }
});

test('opening the modal takes the stored umpire; an unchanged "Phân" closes without a PUT', { timeout: 60_000 }, async () => {
  const { page, context, state } = await open('/events/e1');
  try {
    await expect(lane(page).getByText('Chưa phân trọng tài')).toBeVisible();
    state.umpire = OFFICIALS[1]; // assigned on another device after the board loaded
    await assign(page).click();
    await expect(dialog(page).locator('.ant-select-selection-item')).toHaveText('Tổng Bình · Tổng trọng tài');
    await dialog(page).getByRole('button', { name: 'Phân', exact: true }).click();
    await expect(dialog(page)).toBeHidden();
    assert.deepEqual(state.puts, []);
    assert.equal(state.umpire.id, 'u2');
  } finally { await context.close(); }
});

test('a failed officials lookup shows an error with retry, not an empty list; retry fills the options', { timeout: 60_000 }, async () => {
  const { page, context, state } = await open('/events/e1', { officialsFail: 99 });
  try {
    await assign(page).click();
    // The query retries a few times before it reports the error.
    await expect(dialog(page).getByText('Không tải được danh sách trọng tài')).toBeVisible({ timeout: 25_000 });
    await expect(dialog(page).getByRole('button', { name: 'Phân', exact: true })).toBeDisabled();
    state.officialsFail = 0;
    await dialog(page).getByRole('button', { name: 'Thử lại' }).click();
    await expect(dialog(page).getByText('Không tải được danh sách trọng tài')).toBeHidden();
    await field(page).click();
    await expect(page.locator('.ant-select-item-option', { hasText: 'Trọng tài An · Trọng tài' })).toBeVisible();
  } finally { await context.close(); }
});
