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

test('Esc while renaming drops only the draft: the dialog stays open, focus returns to the link, a second Esc closes the dialog', { timeout: 90_000 }, async () => {
  const { page, state, dialog } = await openRoster();
  try {
    const link = dialog.getByRole('button', { name: 'Đổi tên đội' });
    await link.click();
    const input = dialog.getByLabel('Tên đội');
    await input.fill('Bản nháp');
    await input.press('Escape');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Tên đội')).toHaveCount(0);
    await expect(link).toBeFocused();
    await link.click();
    await expect(dialog.getByLabel('Tên đội')).toHaveValue('Hà Nội A'); // the draft is gone
    await dialog.getByLabel('CLB').press('Escape'); // the club input cancels too
    await expect(dialog).toBeVisible();
    await expect(link).toBeFocused();
    await link.press('Escape');
    await expect(dialog).toBeHidden();
    assert.deepEqual(state.writes, []);
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('the captain row has "Bỏ đội trưởng": it sends {playerId:null} and the tag goes; read-only roles see the tag and no link', { timeout: 90_000 }, async () => {
  const { page, state, dialog } = await openRoster();
  try {
    await expect(dialog.getByText('Đội trưởng', { exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Bỏ đội trưởng: Trần Văn Bình' })).toHaveCount(0); // only the captain has it
    await dialog.getByRole('button', { name: 'Bỏ đội trưởng: Nguyễn Văn An' }).click();
    await expect(page.locator('.ant-message').getByText('Đã bỏ đội trưởng')).toBeVisible();
    assert.deepEqual(state.writes.at(-1), { method: 'PUT', endpoint: '/admin/entries/e1/team-captain', body: { playerId: null } });
    await expect(dialog.getByText('Đội trưởng', { exact: true })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: /^Bỏ đội trưởng/ })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Đặt làm đội trưởng: Nguyễn Văn An' })).toBeFocused();
    await dialog.getByRole('button', { name: 'Đặt làm đội trưởng: Nguyễn Văn An' }).click();
    await expect(dialog.getByRole('button', { name: 'Bỏ đội trưởng: Nguyễn Văn An' })).toBeFocused();
  } finally { await page.close(); }
  const readOnly = await openRoster({ role: 'RESULTS_OPERATOR' });
  try {
    await expect(readOnly.dialog.getByText('Đội trưởng', { exact: true })).toBeVisible();
    await expect(readOnly.dialog.getByRole('button', { name: /đội trưởng/i })).toHaveCount(0);
    assert.deepEqual(readOnly.state.writes, []);
  } finally { await readOnly.page.close(); }
});

test('the last add fills the team: the full line ends in a full stop and takes focus; a dialog opened full does not steal it', { timeout: 90_000 }, async () => {
  const opened = await open(ENTRIES);
  const { page, state } = opened;
  try {
    const roster = state.entries[0].team.members;
    for (const id of ['3', '4']) roster.push({ ...roster[0], playerId: id, fullName: `Thành viên ${id}`, code: `P${id}`, isCaptain: false });
    await page.reload();
    await page.getByRole('button', { name: 'Thành viên: Hà Nội A' }).click();
    const dialog = rosterDialog(page, 'Hà Nội A');
    await expect(dialog.getByText(/^Đã đủ/)).toHaveCount(0);
    await pickLookupPlayer(dialog, page);
    await dialog.getByRole('button', { name: 'Thêm vào đội' }).click();
    const full = dialog.getByText('Đã đủ 5 VĐV.', { exact: true });
    await expect(full).toBeVisible();
    await expect(full).toHaveAttribute('role', 'status');
    await expect(full).toBeFocused();
    await dialog.getByRole('button', { name: 'Đóng' }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: 'Thành viên: Hà Nội A' }).click();
    await expect(dialog.getByText('Đã đủ 5 VĐV.', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Đã đủ 5 VĐV.', { exact: true })).not.toBeFocused();
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('the entries toolbar names what it adds: Thêm VĐV, Thêm cặp, Thêm đội', { timeout: 90_000 }, async () => {
  const { page, state } = await open(ENTRIES);
  try {
    await expect(page.getByRole('button', { name: /^plus Thêm đội$/ })).toBeVisible();
    await page.route('**/api/v1/admin/events/e1/sub-events', async (route) => {
      const base = {
        name: null, format: 'KNOCKOUT', hasQualifying: false, hasThirdPlaceMatch: false, maxEntries: null, entryFeeVnd: 0, matchFormatId: 'mf', groupScoringRuleId: null, rankingListId: null,
        category: null, matchFormat: { id: 'mf', name: 'BO5', bestOf: 5, pointsPerGame: 11, winBy: 2 }, groupScoringRule: null, rankingList: null,
      };
      const as = (id, code, kind, teamFormat = null) => ({ ...base, id, code, teamFormat, discipline: { id: `d-${id}`, code, name: code, competitorKind: kind, genderRule: 'MEN' } });
      const team = as('s1', 'MT', 'TEAM', 'FIVE_SINGLES');
      await route.fulfill({ json: { data: [team, as('s2', 'MD', 'DOUBLES'), as('s3', 'MS', 'SINGLES')] } });
    });
    await page.reload();
    await page.locator('.ant-segmented-item').filter({ hasText: 'MD' }).click();
    await expect(page.getByRole('button', { name: /^plus Thêm cặp$/ })).toBeVisible();
    await page.getByRole('button', { name: /^plus Thêm cặp$/ }).click();
    await expect(page.getByText('Thêm cặp vào MD', { exact: true })).toBeVisible();
    await page.locator('.ant-segmented-item').filter({ hasText: 'MS' }).click();
    await expect(page.getByRole('button', { name: /^plus Thêm VĐV$/ })).toBeVisible();
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('a refused captain write returns focus to the clicked button and leaves no stale focus behind', { timeout: 90_000 }, async () => {
  const { page, state, dialog } = await openRoster();
  try {
    state.refuse = (method, action) => (action === 'team-captain' ? refuse(409, 'TEAM_BUSY', 'Không đổi được đội trưởng') : null);
    const clear = dialog.getByRole('button', { name: 'Bỏ đội trưởng: Nguyễn Văn An' });
    await clear.click();
    await expect(page.locator('.ant-message').getByText('Không đổi được đội trưởng')).toBeVisible();
    await expect(clear).toBeEnabled();
    await expect(clear).toBeFocused();
    await expect(dialog.getByText('Đội trưởng', { exact: true })).toBeVisible();
    // No stale pending focus: moving on to another control keeps focus there across re-renders.
    const rename = dialog.getByRole('button', { name: 'Đổi tên đội' });
    await rename.focus();
    await dialog.getByRole('button', { name: 'Đặt làm đội trưởng: Trần Văn Bình' }).hover();
    await expect(rename).toBeFocused();
    // The same on the set path.
    const set = dialog.getByRole('button', { name: 'Đặt làm đội trưởng: Trần Văn Bình' });
    await set.click();
    await expect(set).toBeEnabled();
    await expect(set).toBeFocused();
    assert.deepEqual(state.writes.map((write) => write.body), [{ playerId: null }, { playerId: '2' }]);
  } finally { await page.close(); }
});
