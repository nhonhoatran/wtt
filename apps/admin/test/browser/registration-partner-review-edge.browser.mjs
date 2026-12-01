// Edges of the partner review: an override after a refused link, a failed review load, a role without players.create.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CANDIDATE, CREATE, DUYET, INELIGIBLE, MIXED, TAB, dialog, expect, mockPartner, open, partnerRow, row, useHarness } from './registration-partner-review-support.mjs';

const harness = useHarness();
const OVERRIDE = { name: /(?:^| )Duyệt với lý do ghi đè$/ };

test('override after a refused link re-sends the link, not a create; links wait for the reason', { timeout: 90_000 }, async () => {
  const rows = [partnerRow('rp1', 'Lê Một', [CANDIDATE])];
  const { page, context, state } = await open(harness, 1440, TAB, { extraRows: rows });
  try {
    await mockPartner(page, state, rows);
    state.onApprove = (body) => (body.overrideReason ? undefined : INELIGIBLE);
    await row(page, 'Lê Một').getByRole('button', DUYET).click();
    const modal = dialog(page, 'Duyệt đăng ký');
    await modal.getByRole('button', { name: 'Liên kết hồ sơ này', exact: true }).click();
    await dialog(page, 'Liên kết với P0001').getByRole('button', { name: 'Liên kết hồ sơ này', exact: true }).click();
    await expect(modal.getByText('Quá tuổi quy định của nội dung')).toBeVisible();
    assert.deepEqual(state.partnerPosts, [{ id: 'rp1', body: { partner: { playerId: 'pl1' } } }]);

    await expect(modal.getByRole('button', OVERRIDE)).toBeDisabled();
    await expect(modal.getByRole('button', { name: 'Liên kết hồ sơ này', exact: true })).toBeDisabled();
    await modal.getByLabel('Lý do ghi đè (nội bộ)').fill('BTC đặc cách');
    await expect(modal.getByRole('button', { name: 'Liên kết hồ sơ này', exact: true })).toBeEnabled();
    await modal.getByRole('button', OVERRIDE).click();
    await expect(modal).toHaveCount(0);
    assert.deepEqual(state.partnerPosts[1], { id: 'rp1', body: { overrideReason: 'BTC đặc cách', partner: { playerId: 'pl1' } } });
    assert.equal(state.partnerPosts.length, 2);
  } finally { await context.close(); }
});

test('override after a refused create re-sends the create', { timeout: 90_000 }, async () => {
  const rows = [partnerRow('rp2', 'Phạm Hai', [])];
  const { page, context, state } = await open(harness, 1440, TAB, { extraRows: rows });
  try {
    await mockPartner(page, state, rows);
    state.onApprove = (body) => (body.overrideReason ? undefined : INELIGIBLE);
    await row(page, 'Phạm Hai').getByRole('button', DUYET).click();
    const modal = dialog(page, 'Duyệt đăng ký');
    await modal.getByRole('button', CREATE).click();
    await expect(modal.getByText('Quá tuổi quy định của nội dung')).toBeVisible();
    await modal.getByLabel('Lý do ghi đè (nội bộ)').fill('BTC đặc cách');
    await modal.getByRole('button', OVERRIDE).click();
    await expect(modal).toHaveCount(0);
    assert.deepEqual(state.partnerPosts[1].body, { overrideReason: 'BTC đặc cách', partner: { create: MIXED } });
  } finally { await context.close(); }
});

test('a failed review load shows the error, refreshes the table once and keeps approve closed', { timeout: 90_000 }, async () => {
  const rows = [partnerRow('rp1', 'Lê Một', [CANDIDATE])];
  const { page, context, state } = await open(harness, 1440, TAB, { extraRows: rows });
  try {
    await mockPartner(page, state, rows);
    state.reviewStatus = 409;
    const lists = state.lists.length;
    await row(page, 'Lê Một').getByRole('button', DUYET).click();
    const modal = dialog(page, 'Duyệt đăng ký');
    await expect(modal.getByText('Yêu cầu đăng ký không còn ở trạng thái chờ duyệt')).toBeVisible();
    await expect.poll(() => state.lists.length).toBeGreaterThan(lists);
    await expect(modal.getByRole('button', CREATE)).toBeDisabled();
    const settled = state.lists.length;
    await page.waitForTimeout(1500);
    assert.equal(state.lists.length, settled, 'refreshed after the failure, not in a loop');
  } finally { await context.close(); }
});

test('a role without players.create cannot create: the primary button stays disabled, links still work', { timeout: 90_000 }, async () => {
  const rows = [partnerRow('rp1', 'Lê Một', [CANDIDATE])];
  const context = await harness.browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const state = { lists: [] };
  try {
    await mockPartner(page, state, rows);
    // The page-level fixture (online-registrations.html) lets an operator role reach the tab; the API still decides what it may write.
    await page.route('**/api/v1/**', (route) => {
      const endpoint = new URL(route.request().url()).pathname.replace('/api/v1', '');
      if (endpoint === '/auth/me') return route.fulfill({ json: { data: { id: 'a', name: 'QA', email: 'qa@example.test', role: 'RESULTS_OPERATOR', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } } } });
      if (endpoint === '/admin/events/fixture-event/sub-events') return route.fulfill({ json: { data: [{ id: 'sub-1', code: 'MS', name: 'Đơn nam', maxEntries: null, discipline: { id: 'd', code: 'MS', name: 'Đơn nam', competitorKind: 'SINGLES', genderRule: 'MEN' }, category: null }] } });
      if (endpoint === '/admin/registrations') return route.fulfill({ json: { data: rows, total: 1 } });
      if (endpoint.startsWith('/admin/registrations/rp1')) return route.fallback();
      return route.fulfill({ json: { data: [], total: 0 } });
    });
    await page.goto(`${harness.origin}/test/browser/online-registrations.html?scene=tab`);
    await row(page, 'Lê Một').getByRole('button', DUYET).click();
    const modal = dialog(page, 'Duyệt đăng ký');
    await expect(modal.getByRole('button', { name: 'Liên kết hồ sơ này', exact: true })).toBeVisible();
    await expect(modal.getByRole('button', CREATE)).toBeDisabled();
  } finally { await context.close(); }
});
