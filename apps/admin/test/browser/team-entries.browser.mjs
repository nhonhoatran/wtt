// Team ("Đồng đội") kind, tie format, bulk create, team entries and the read-only roster: real admin code, mocked HTTP only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ENTRIES, expect, harness, open, pickLookupPlayer, rosterDialog } from './team-entries-support.mjs';

const tieFormatOption = (page) => page.locator('.ant-select-item-option').filter({ hasText: '5 trận đơn (A-X, B-Y, C-Z, A-Y, B-X)' });

test('disciplines offer "Đồng đội"; ranking lists keep only singles and doubles', { timeout: 90_000 }, async () => {
  const { page, state } = await open('/disciplines/create');
  try {
    await page.getByLabel('Đơn, đôi hay đồng đội').click();
    // antd's a11y listbox mirrors only the first options; the rendered list item carries the label.
    await expect(page.locator('.ant-select-item-option').getByText('Đồng đội', { exact: true })).toBeVisible();
    await page.goto(`${harness.origin}/ranking-lists/create`);
    await expect(page.getByRole('radio', { name: 'Đôi' })).toBeVisible();
    // Count only the singles/doubles group: the form also has the ranking method radios.
    await expect(page.locator('.ant-radio-group').filter({ has: page.getByRole('radio', { name: 'Đôi' }) }).getByRole('radio')).toHaveCount(2);
    await expect(page.getByText('Đồng đội')).toHaveCount(0);
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('a team sub-event asks for the tie format and hides the ranking list and the qualifying switch', { timeout: 90_000 }, async () => {
  const { page, state } = await open('/test/browser/team-entries.html?case=modal');
  try {
    await expect(page.getByLabel('Thể thức đồng đội')).toBeVisible();
    await expect(page.getByText('5 trận đơn (A-X, B-Y, C-Z, A-Y, B-X)')).toBeVisible();
    await expect(page.getByText('Áp dụng cho từng trận trong trận đồng đội.')).toBeVisible();
    await expect(page.getByText('Mỗi VĐV với nội dung đơn, mỗi cặp với nội dung đôi, mỗi đội với nội dung đồng đội. Để 0 nếu miễn phí.')).toBeVisible();
    await expect(page.getByText('Bảng xếp hạng', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('switch', { name: 'Có vòng loại' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Lưu' }).click();
    await expect.poll(() => state.writes.length).toBe(1);
    assert.equal(state.writes[0].body.teamFormat, 'FIVE_SINGLES');
    assert.equal('hasQualifying' in state.writes[0].body, false);
  } finally { await page.close(); }
});

test('bulk create: team only needs the tie format and sends no ranking list; team mixed with singles cannot be sent', { timeout: 90_000 }, async () => {
  const { page, state } = await open('/test/browser/team-entries.html?case=bulk');
  try {
    await page.getByRole('checkbox', { name: 'Đồng đội nam' }).check();
    await expect(page.getByLabel('Thể thức đồng đội')).toBeVisible();
    await expect(page.getByText('Bảng xếp hạng', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Tạo 1 nội dung' }).click();
    await expect(page.getByText('Chọn thể thức đồng đội', { exact: true })).toBeVisible();
    assert.equal(state.writes.length, 0);
    await page.getByLabel('Thể thức đồng đội').click();
    await tieFormatOption(page).click();
    await page.getByRole('button', { name: 'Tạo 1 nội dung' }).click();
    await expect.poll(() => state.writes.length).toBe(1);
    const { defaults, items } = state.writes[0].body;
    assert.deepEqual(items, [{ disciplineId: 'dt', categoryId: null }]);
    assert.equal(defaults.teamFormat, 'FIVE_SINGLES');
    assert.equal('rankingListId' in defaults, false);
    // A successful create clears the picks.
    await page.getByRole('checkbox', { name: 'Đồng đội nam' }).check();
    await page.getByRole('checkbox', { name: 'Đơn nam' }).check();
    await expect(page.getByText('Nội dung đồng đội cần tạo riêng, không chọn chung với nội dung đơn hoặc đôi.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tạo 2 nội dung' })).toBeDisabled();
  } finally { await page.close(); }
});

test('the table shows the team, its roster line and club, without ranking points; the toolbar says "Thêm đội"', { timeout: 90_000 }, async () => {
  const { page } = await open(ENTRIES);
  try {
    await expect(page.getByText('Danh sách hiện có · 1 đội')).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Đội', exact: true })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Điểm xếp hạng' })).toHaveCount(0);
    await expect(page.getByText('2 VĐV · Đội trưởng Nguyễn Văn An')).toBeVisible();
    await expect(page.getByRole('cell', { name: 'CLB Hà Nội' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Thêm đội' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Thêm VĐV' })).toHaveCount(0);
  } finally { await page.close(); }
});

test('adding a team opens its roster, where a member is added and made captain', { timeout: 90_000 }, async () => {
  const { page, state } = await open(ENTRIES);
  try {
    // Only the toolbar toggle exists until the panel opens; the panel's submit has the same name.
    await page.getByRole('button', { name: 'Thêm đội' }).click();
    const panel = page.locator('.ant-card').filter({ hasText: 'Thêm đội vào MT' });
    await expect(panel.getByRole('button', { name: 'Thêm đội' })).toBeDisabled();
    await panel.getByLabel('Tên đội').fill('Đội mới');
    await panel.getByLabel('CLB').fill('CLB Mới');
    await panel.getByRole('button', { name: 'Thêm đội' }).click();
    const dialog = rosterDialog(page, 'Đội mới');
    await expect(dialog.getByText('Cần 3–5 VĐV theo thể thức.')).toBeVisible();
    await expect(dialog.getByText('Chưa có thành viên')).toBeVisible();
    assert.deepEqual(state.writes[0].body, { name: 'Đội mới', club: 'CLB Mới' });
    await pickLookupPlayer(dialog, page);
    await dialog.getByRole('button', { name: 'Thêm vào đội' }).click();
    await expect(dialog.getByText('Lê Văn Cường', { exact: true })).toBeVisible();
    assert.deepEqual(state.writes.at(-1), { method: 'POST', endpoint: '/admin/entries/e2/team-members', body: { playerId: 'p9' } });
    await expect(page.locator('.ant-message').getByText('Đã thêm vào đội')).toBeVisible();
    await dialog.getByRole('button', { name: 'Đặt làm đội trưởng: Lê Văn Cường' }).click();
    await expect(dialog.getByText('Đội trưởng', { exact: true })).toBeVisible();
    assert.deepEqual(state.writes.at(-1), { method: 'PUT', endpoint: '/admin/entries/e2/team-captain', body: { playerId: 'p9' } });
    await dialog.getByRole('combobox', { name: 'Thêm VĐV vào đội' }).fill('Cường');
    await expect(page.locator('.ant-select-item-option').filter({ hasText: 'Lê Văn Cường' })).toHaveCount(0); // a member is excluded
    await dialog.getByRole('button', { name: 'Đóng' }).click();
    await expect(page.getByText('1 VĐV · Đội trưởng Lê Văn Cường')).toBeVisible();
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('a results operator opens the roster as a list only', { timeout: 90_000 }, async () => {
  const { page, state } = await open(ENTRIES, { role: 'RESULTS_OPERATOR' });
  try {
    await expect(page.getByText('2 VĐV · Đội trưởng Nguyễn Văn An')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Rút' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Thành viên: Hà Nội A' }).click();
    const dialog = rosterDialog(page, 'Hà Nội A');
    await expect(dialog.getByText('Trần Văn Bình', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Đội trưởng', { exact: true })).toBeVisible();
    await expect(dialog.getByRole('combobox')).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: /^Bỏ khỏi đội|^Đặt làm đội trưởng|Đổi tên đội/ })).toHaveCount(0);
    assert.deepEqual(state.writes, []);
  } finally { await page.close(); }
});
