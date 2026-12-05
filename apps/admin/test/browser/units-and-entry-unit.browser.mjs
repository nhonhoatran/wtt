// Units catalog create, "Chuyển đơn vị" on a player and the entry "Đơn vị" controls: real admin code, mocked HTTP only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AMBIGUOUS_TEXT, ENTRIES, expect, open, option } from './units-and-entry-unit-support.mjs';

const WIDTHS = [1440, 390];

for (const width of WIDTHS) {
  test(`catalog: create a unit at ${width}px`, { timeout: 90_000 }, async () => {
    const { page, state } = await open('/units', { width });
    try {
      await expect(page.getByText('Hà Nội', { exact: true }).first()).toBeVisible();
      await page.goto(page.url().replace('/units', '/units/create'));
      await page.getByLabel('Mã').fill('DANANG');
      await page.getByLabel('Tên', { exact: true }).fill('Đà Nẵng');
      await page.getByLabel('Loại').click();
      await option(page, 'Tỉnh').first().click();
      await page.getByRole('button', { name: 'Tạo đơn vị' }).click();
      await expect.poll(() => state.writes.length).toBe(1);
      assert.equal(state.writes[0].endpoint, '/admin/units');
      assert.equal(state.writes[0].body.code, 'DANANG');
      assert.equal(state.writes[0].body.name, 'Đà Nẵng');
      assert.deepEqual(state.errors, []);
    } finally { await page.close(); }
  });

  test(`player: "Chuyển đơn vị" sends the unit and the start date at ${width}px`, { timeout: 90_000 }, async () => {
    const { page, state } = await open('/players/p1/edit', { width });
    try {
      await expect(page.getByText('Đơn vị thi đấu')).toBeVisible();
      await expect(page.getByText('Hiện tại', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Chuyển đơn vị' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('combobox', { name: 'Đơn vị' }).click();
      await option(page, 'TP Hồ Chí Minh').click();
      await dialog.getByRole('button', { name: 'Chuyển đơn vị' }).click();
      await expect.poll(() => state.writes.length).toBe(1);
      assert.equal(state.writes[0].endpoint, '/admin/players/p1/units');
      assert.equal(state.writes[0].body.unitId, 'u2');
      assert.match(state.writes[0].body.fromDate, /^\d{4}-\d{2}-\d{2}$/);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByRole('cell', { name: 'HCM – TP Hồ Chí Minh' })).toBeVisible();
      assert.deepEqual(state.errors, []);
    } finally { await page.close(); }
  });

  test(`player: an overlapping start date is refused under the date field at ${width}px`, { timeout: 90_000 }, async () => {
    const fail = (method, endpoint) => (endpoint === '/admin/players/p1/units' ? [409, 'UNIT_STINT_OVERLAP', 'overlap'] : null);
    const { page, state } = await open('/players/p1/edit', { width, fail });
    try {
      await page.getByRole('button', { name: 'Chuyển đơn vị' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('combobox', { name: 'Đơn vị' }).click();
      await option(page, 'TP Hồ Chí Minh').click();
      await dialog.getByRole('button', { name: 'Chuyển đơn vị' }).click();
      await expect(dialog.getByText('Ngày bắt đầu trùng hoặc nằm trước các giai đoạn đơn vị đã có của VĐV')).toBeVisible();
      assert.equal(state.writes.length, 1);
    } finally { await page.close(); }
  });

  test(`entries: the "Đơn vị" column edits one entry at ${width}px`, { timeout: 90_000 }, async () => {
    const { page, state } = await open(ENTRIES, { width });
    try {
      await expect(page.getByRole('columnheader', { name: 'Đơn vị' })).toBeVisible();
      await page.getByRole('combobox', { name: 'Đơn vị của Trần Văn Bình' }).click();
      await option(page, 'TP Hồ Chí Minh').click();
      await expect.poll(() => state.writes.length).toBe(1);
      assert.equal(state.writes[0].method, 'PATCH');
      assert.equal(state.writes[0].endpoint, '/admin/entries/e2');
      assert.deepEqual(state.writes[0].body, { unitId: 'u2' });
      assert.deepEqual(state.errors, []);
    } finally { await page.close(); }
  });

  test(`entries: a refused unit shows under the control at ${width}px`, { timeout: 90_000 }, async () => {
    const fail = (method, endpoint) => (method === 'PATCH' ? [422, 'UNIT_INACTIVE', 'inactive'] : null);
    const { page } = await open(ENTRIES, { width, fail });
    try {
      await page.getByRole('combobox', { name: 'Đơn vị của Trần Văn Bình' }).click();
      await option(page, 'TP Hồ Chí Minh').click();
      await expect(page.getByRole('alert').filter({ hasText: 'Đơn vị này đã ngừng sử dụng' })).toBeVisible();
    } finally { await page.close(); }
  });

  test(`entries: adding a player shows the ambiguous-unit warning, the fill button reports counts at ${width}px`, { timeout: 90_000 }, async () => {
    const { page, state } = await open(ENTRIES, { width });
    try {
      await page.getByRole('button', { name: 'Thêm VĐV' }).click();
      await page.getByRole('combobox', { name: 'Thêm VĐV' }).fill('Cường');
      await option(page, 'Lê Văn Cường').click();
      await page.getByRole('button', { name: 'Thêm vào danh sách' }).click();
      await expect.poll(() => state.writes.length).toBe(1);
      assert.equal(state.writes[0].endpoint, '/admin/sub-events/s1/entries');
      assert.equal('unitId' in state.writes[0].body, false);
      await expect(page.getByText(AMBIGUOUS_TEXT)).toBeVisible();
      await page.getByRole('button', { name: 'Điền đơn vị từ hồ sơ VĐV' }).click();
      await expect(page.getByText('Đã điền 1 đơn vị; 1 cặp khác đơn vị, cần chọn tay')).toBeVisible();
      assert.equal(state.writes[1].endpoint, '/admin/sub-events/s1/entries/fill-units');
    } finally { await page.close(); }
  });
}
