// A-B-C side by lot and the roster maximum: real admin code, mocked HTTP shaped like the V2-02e API.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawer, useHarness } from './phone-score-entry-support.mjs';
import { dialog, open as openHub, row } from './registration-payment-inbox-support.mjs';
import { ENTRIES, expect, harness, open as openEntries, rosterDialog } from './team-entries-support.mjs';
import { detailOf, FULL_LINEUP, openTie, tieState } from './tie-score-entry-support.mjs';

// `openTie` opens pages on the score-entry harness; the hub and roster tests use the team-entries one.
useHarness();

const TEAM_SUB_EVENT = {
  id: 'sub-1', code: 'MT', name: 'Đồng đội nam', format: 'KNOCKOUT', hasQualifying: false, hasThirdPlaceMatch: false, maxEntries: null, entryFeeVnd: 0, matchFormatId: 'mf', groupScoringRuleId: null, rankingListId: null,
  teamFormat: 'FOUR_SINGLES_ONE_DOUBLES', teamSideByLot: false, teamRosterMax: null,
  discipline: { id: 'dt', code: 'MT', name: 'Đồng đội nam', competitorKind: 'TEAM', genderRule: 'MEN' }, category: null, matchFormat: { id: 'mf', name: 'BO5', bestOf: 5, pointsPerGame: 11, winBy: 2 }, groupScoringRule: null, rankingList: null,
};

/** The tie of `openTie` as a sub-event with the lot switch: `lot` = { abcSide: 1 | 2 | null }. The PUT tie-sides route answers like the API. */
async function withLot(page, server, lot) {
  const view = () => {
    const detail = detailOf(server.state);
    const locked = Object.keys(server.state.lineup.side1).length + Object.keys(server.state.lineup.side2).length > 0;
    return { ...detail, tie: { ...detail.tie, sideByLot: true, abcSide: lot.abcSide ?? 1, sidesPending: lot.abcSide === null, sidesLocked: locked } };
  };
  await page.route(/\/api\/v1\/admin\/matches\/t1$/, (route) => (route.request().method() === 'GET' ? route.fulfill({ json: { data: view() } }) : route.fallback()));
  await page.route(/\/api\/v1\/admin\/matches\/t1\/tie-sides$/, (route) => {
    const body = route.request().postDataJSON();
    server.sideWrites.push(body);
    if (body.expectedVersion !== server.state.version) return route.fulfill({ status: 409, json: { error: { code: 'MATCH_VERSION_CONFLICT', message: 'Trận vừa được cập nhật bởi người khác. Tải lại rồi thao tác lại', currentVersion: 9 } } });
    lot.abcSide = body.abcSide;
    server.state.version += 1;
    return route.fulfill({ json: { data: view() } });
  });
  await page.reload();
}

test('the lot picker sends the side, then the line-up columns relabel to the drawn A-B-C side', { timeout: 90_000 }, async () => {
  const { page, context, server } = await openTie(1280, { state: tieState() });
  server.sideWrites = [];
  try {
    await withLot(page, server, { abcSide: null });
    await expect(drawer(page).getByText('Nhập kết quả bốc thăm bên A-B-C trước khi xếp thứ tự thi đấu')).toBeVisible();
    await expect(drawer(page).getByRole('button', { name: 'Lưu thứ tự thi đấu' })).toHaveCount(0);
    await drawer(page).getByRole('radio', { name: 'CLB Sài Gòn' }).check();
    await drawer(page).getByRole('button', { name: 'Lưu kết quả bốc thăm' }).click();
    await expect.poll(() => server.sideWrites).toEqual([{ abcSide: 2, expectedVersion: 3 }]);
    await expect(drawer(page).getByText('Nhập kết quả bốc thăm bên A-B-C trước khi xếp thứ tự thi đấu')).toHaveCount(0);
    // Side 2 (CLB Sài Gòn) plays A-B-C, side 1 plays X-Y-Z.
    await expect(drawer(page).getByRole('combobox', { name: 'A · CLB Sài Gòn' })).toBeVisible();
    await expect(drawer(page).getByRole('combobox', { name: 'X · CLB Hà Nội' })).toBeVisible();
    await expect(drawer(page).getByRole('combobox', { name: 'A · CLB Hà Nội' })).toHaveCount(0);
    assert.deepEqual(server.errors, []);
  } finally {
    await context.close();
  }
});

test('once a line-up exists the lot is text and cannot be changed', { timeout: 90_000 }, async () => {
  const { page, context, server } = await openTie(1280, { state: tieState({ lineup: FULL_LINEUP }) });
  server.sideWrites = [];
  try {
    await withLot(page, server, { abcSide: 1 });
    await expect(drawer(page).getByText('CLB Hà Nội đánh A-B-C')).toBeVisible();
    await expect(drawer(page).getByRole('radio')).toHaveCount(0);
    await expect(drawer(page).getByRole('button', { name: 'Lưu kết quả bốc thăm' })).toHaveCount(0);
    assert.deepEqual(server.sideWrites, []);
  } finally {
    await context.close();
  }
});

test('a tie of a sub-event without the lot switch shows no picker', { timeout: 90_000 }, async () => {
  const { page, context } = await openTie(1280, { state: tieState() });
  try {
    await expect(drawer(page).getByText('Thứ tự thi đấu', { exact: true })).toBeVisible();
    await expect(drawer(page).getByText('Đội chọn A-B-C')).toHaveCount(0);
    await expect(drawer(page).getByRole('radio')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('the sub-event form of a team content has the lot switch and the roster maximum, and sends both', { timeout: 90_000 }, async () => {
  const { page, context, state } = await openHub(harness, 1440, '/events/e1/sub-events');
  try {
    await page.route('**/api/v1/admin/events/e1/sub-events', (route) => route.fulfill({ json: { data: [TEAM_SUB_EVENT] } }));
    await page.route('**/api/v1/admin/events/e1/sub-events/sub-1', (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      state.patches.push(route.request().postDataJSON());
      return route.fulfill({ json: { data: TEAM_SUB_EVENT } });
    });
    await page.reload();
    await row(page, 'Đồng đội nam').getByRole('button', { name: 'Sửa', exact: true }).click();
    const modal = dialog(page, 'Sửa nội dung');
    const lotSwitch = modal.getByRole('switch', { name: 'Bốc thăm bên A-B-C / X-Y-Z từng trận' });
    const max = modal.getByLabel('Số VĐV tối đa mỗi đội');
    await expect(modal.getByText('Tắt: đội ghi trước luôn là A-B-C. Khóa khi nội dung đã có bốc thăm.')).toBeVisible();
    await expect(max).toHaveAttribute('placeholder', 'Theo thể thức (4)');
    await lotSwitch.click();
    await max.fill('5');
    await modal.getByRole('button', { name: /Lưu$/ }).click();
    await expect.poll(() => state.patches.length).toBe(1);
    assert.equal(state.patches[0].teamSideByLot, true);
    assert.equal(state.patches[0].teamRosterMax, 5);
  } finally {
    await context.close();
  }
});

test('the roster dialog counts the sub-event maximum: 5 on a 4-player preset, full only at 5', { timeout: 90_000 }, async () => {
  const { page, state } = await openEntries(ENTRIES);
  try {
    await page.route('**/api/v1/admin/events/e1/sub-events', (route) => route.fulfill({ json: { data: [{ ...TEAM_SUB_EVENT, id: 's1', teamRosterMax: 5 }] } }));
    const roster = state.entries[0].team.members;
    for (const id of ['3', '4']) roster.push({ ...roster[0], playerId: id, fullName: `Thành viên ${id}`, code: `P${id}`, isCaptain: false });
    await page.reload();
    await page.getByRole('button', { name: 'Thành viên: Hà Nội A' }).click();
    const dialogOf = rosterDialog(page, 'Hà Nội A');
    await expect(dialogOf.getByText('Cần 2–5 VĐV theo nội dung.')).toBeVisible();
    await expect(dialogOf.getByText(/^Đã đủ/)).toHaveCount(0);
    roster.push({ ...roster[0], playerId: '5', fullName: 'Thành viên 5', code: 'P5', isCaptain: false });
    await page.reload();
    await page.getByRole('button', { name: 'Thành viên: Hà Nội A' }).click();
    await expect(dialogOf.getByText('Đã đủ 5 VĐV.', { exact: true })).toBeVisible();
  } finally {
    await page.close();
  }
});
