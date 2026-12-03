// Roster dialog refusals, ADMIN override, stale-roster resync and rename: real admin code, mocked HTTP shaped like the 31b API.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ENTRIES, expect, FULL, open, pickLookupPlayer, refuse, rosterDialog } from './team-entries-support.mjs';

const PLAYED = 'Đã thi đấu trong trận đồng đội, không bỏ được';
const GENDER = 'Lê Văn Cường không đúng giới tính của nội dung';

async function openRoster(options) {
  const opened = await open(ENTRIES, options);
  await opened.page.getByRole('button', { name: 'Thành viên: Hà Nội A' }).click();
  return { ...opened, dialog: rosterDialog(opened.page, 'Hà Nội A') };
}

test('a full team shows the refusal; a member who played cannot be removed; removing the captain clears it', { timeout: 90_000 }, async () => {
  const { page, state, dialog } = await openRoster();
  try {
    state.refuse = (method, action) => (method === 'POST' && action === 'team-members' ? refuse(409, 'TEAM_FULL', FULL) : null);
    await pickLookupPlayer(dialog, page);
    await dialog.getByRole('button', { name: 'Thêm vào đội' }).click();
    await expect(dialog.getByRole('alert').getByText(FULL)).toBeVisible();
    const played = dialog.getByRole('button', { name: 'Bỏ khỏi đội: Trần Văn Bình' });
    await expect(played).toBeDisabled();
    await played.locator('xpath=..').hover();
    await expect(page.getByRole('tooltip', { name: PLAYED })).toBeVisible();
    await page.mouse.move(0, 0); // the tooltip sits over the row above
    await expect(page.getByRole('tooltip', { name: PLAYED })).toBeHidden();
    await dialog.getByRole('button', { name: 'Bỏ khỏi đội: Nguyễn Văn An' }).click();
    await expect(page.locator('.ant-message').getByText('Đã bỏ khỏi đội')).toBeVisible();
    assert.deepEqual(state.writes.at(-1), { method: 'DELETE', endpoint: '/admin/entries/e1/team-members/1', body: null });
    await expect(dialog.getByText('Đội trưởng', { exact: true })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Đóng' }).click();
    await expect(page.getByText('1 VĐV', { exact: true })).toBeVisible();
  } finally { await page.close(); }
});

test('an ADMIN adds an ineligible member with a reason (issues carry no overridable key, as the API sends them)', { timeout: 90_000 }, async () => {
  const { page, state, dialog } = await openRoster();
  try {
    state.refuse = (method, action, body) =>
      method === 'POST' && action === 'team-members' && !body.overrideReason
        ? refuse(422, 'TEAM_MEMBER_NOT_ELIGIBLE', GENDER, { issues: [{ code: 'GENDER', message: GENDER, playerId: 'p9' }] })
        : null;
    await pickLookupPlayer(dialog, page);
    await dialog.getByRole('button', { name: 'Thêm vào đội' }).click();
    await expect(dialog.getByRole('alert').getByText(GENDER)).toBeVisible();
    await dialog.getByRole('button', { name: 'Vẫn thêm (cần lý do)' }).click();
    await dialog.getByPlaceholder('Lý do ghi đè, vd: BTC đặc cách').fill('BTC đặc cách');
    await dialog.getByRole('button', { name: 'Thêm với lý do' }).click();
    await expect(dialog.getByText('Lê Văn Cường', { exact: true })).toBeVisible();
    assert.deepEqual(state.writes.slice(-2).map((write) => write.body), [{ playerId: 'p9' }, { playerId: 'p9', overrideReason: 'BTC đặc cách' }]);
  } finally { await page.close(); }
});

test('a stale roster resyncs: a member who played meanwhile locks, a member removed meanwhile drops', { timeout: 90_000 }, async () => {
  const { page, state, dialog } = await openRoster();
  try {
    state.refuse = (method, action) => {
      if (method === 'DELETE') return refuse(409, 'TEAM_MEMBER_HAS_PLAYED', 'VĐV đã thi đấu cho đội, không xóa khỏi danh sách được');
      if (action === 'team-captain') return refuse(422, 'VALIDATION_FAILED', 'Dữ liệu không hợp lệ', { fields: { playerId: 'Đội trưởng phải là thành viên của đội' } });
      return null;
    };
    await dialog.getByRole('button', { name: 'Bỏ khỏi đội: Nguyễn Văn An' }).click();
    await expect(page.locator('.ant-message').getByText('VĐV đã thi đấu cho đội, không xóa khỏi danh sách được')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Bỏ khỏi đội: Nguyễn Văn An' })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Đặt làm đội trưởng: Trần Văn Bình' }).click();
    await expect(dialog.getByText('Trần Văn Bình', { exact: true })).toHaveCount(0);
    assert.deepEqual(state.writes.map((write) => write.method), ['DELETE', 'PUT']);
  } finally { await page.close(); }
});

test('the team is renamed from the roster dialog; a refusal shows under the inputs', { timeout: 90_000 }, async () => {
  const { page, state, dialog } = await openRoster();
  try {
    const refusal = 'Tên đội tối đa 120 ký tự';
    state.refuse = (method, action, body) => (action === 'team' && body.name === 'Trùng' ? refuse(422, 'VALIDATION_FAILED', 'Dữ liệu không hợp lệ', { fields: { name: refusal } }) : null);
    await dialog.getByRole('button', { name: 'Đổi tên đội' }).click();
    await expect(dialog.getByRole('button', { name: 'Lưu' })).toBeDisabled(); // nothing changed yet
    await dialog.getByLabel('Tên đội').fill('Trùng');
    await dialog.getByRole('button', { name: 'Lưu' }).click();
    await expect(dialog.getByRole('alert').getByText(refusal)).toBeVisible();
    await dialog.getByLabel('Tên đội').fill('Hà Nội B');
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Lưu' }).click();
    await expect(page.locator('.ant-message').getByText('Đã đổi tên đội')).toBeVisible();
    assert.deepEqual(state.writes.at(-1), { method: 'PATCH', endpoint: '/admin/entries/e1/team', body: { name: 'Hà Nội B', club: 'CLB Hà Nội' } });
    await expect(rosterDialog(page, 'Hà Nội B')).toBeVisible();
    await rosterDialog(page, 'Hà Nội B').getByRole('button', { name: 'Đóng' }).click();
    await expect(page.locator('.ant-table').getByText('Hà Nội B', { exact: true })).toBeVisible();
  } finally { await page.close(); }
});
