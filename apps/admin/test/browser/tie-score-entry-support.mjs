// Mock tie API for the tie drawer specs: real admin routes; Playwright routes stand in for the HTTP server. The tie view is
// built with the shared preset/score helpers the API uses (tie-view.ts), so shapes, states and errors follow the real API.
import { rubberPlayerIds, slotsUsedBy, TEAM_TIE_FORMATS, tieMajority, tieScore } from '@kamito/shared';
import { cell, drawer, fmt, harness } from './phone-score-entry-support.mjs';

// Page steps shared by the tie specs.
export const pick = async (page, label, name) => {
  // The selected-value span overlays the center of a populated Select; click the selector's arrow edge instead.
  const combo = drawer(page).getByRole('combobox', { name: label });
  const index = await combo.evaluate((element) => {
    const content = element.closest('.ant-drawer-content');
    const select = element.closest('.ant-select');
    return content && select ? [...content.querySelectorAll('.ant-select')].indexOf(select) : -1;
  });
  if (index < 0) throw new Error(`Select wrapper not found: ${label}`);
  const selector = drawer(page).locator('.ant-select').nth(index).locator('.ant-select-selector');
  const box = await selector.boundingBox();
  if (!box) throw new Error(`Select not visible: ${label}`);
  await selector.click({ position: { x: box.width - 8, y: box.height / 2 } });
  // The previous dropdown may still be closing: the one just opened is the last.
  await page.locator(`.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option[title="${name}"]`).last().click();
};
export const saveLineup = (page, column) => drawer(page).getByRole('button', { name: 'Lưu thứ tự thi đấu' }).nth(column).click();
export const rubberRow = (page, number) => drawer(page).locator('.ant-table-row').filter({ hasText: `Trận ${number}` });
export const typeGames = async (page, games) => {
  for (const [index, [a, b]] of games.entries()) {
    await cell(page, index, 0).fill(String(a));
    await cell(page, index, 1).fill(String(b));
  }
};
export const confirmRubber = async (page, number) => {
  await drawer(page).getByRole('button', { name: `Chốt trận ${number}` }).click();
  await page.getByRole('dialog').filter({ hasText: 'Xác nhận kết quả?' }).getByRole('button', { name: 'Xác nhận', exact: true }).click();
};

const PRESET = TEAM_TIE_FORMATS.FIVE_SINGLES;
const presetOf = (s) => TEAM_TIE_FORMATS[s.format];
const EVENT = { id: 'e1', name: 'Giải QA', lifecycle: 'ONGOING', timezone: 'Asia/Ho_Chi_Minh', startDate: '2026-11-30' };
const member = (id, fullName) => ({ playerId: id, fullName, code: id.toUpperCase(), birthYear: 2000, gender: 'MALE', club: null, isCaptain: false, hasPlayed: false });
export const ROSTER1 = [member('a1', 'An'), member('a2', 'Bảo'), member('a3', 'Cường'), member('a4', 'Duy')];
export const ROSTER2 = [member('b1', 'Xuân'), member('b2', 'Yên'), member('b3', 'Zũng'), member('b4', 'Vĩnh')];
const team = (id, name, roster) => ({ id, seed: null, status: 'CONFIRMED', stage: 'MAIN', type: 'TEAM', displayName: name, players: roster.map((m) => ({ id: m.playerId, fullName: m.fullName, club: null })), team: { id: `t-${id}`, slug: id, name, club: null } });
export const FULL_LINEUP = { side1: { A: 'a1', B: 'a2', C: 'a3' }, side2: { X: 'b1', Y: 'b2', Z: 'b3' } };
export const VERSION_CONFLICT = { status: 409, json: { error: { code: 'MATCH_VERSION_CONFLICT', message: 'Trận vừa được cập nhật bởi người khác. Tải lại rồi thao tác lại', currentVersion: 9 } } };
/** A 409 tie refusal as `tie-guards.ts` throws it. */
export const refusal = (code, message, extra = {}) => ({ status: 409, json: { error: { code, message, ...extra } } });
export const TIE_DECIDED = refusal('TIE_DECIDED', 'Trận đồng đội đã phân thắng thua. Mở lại trận để sửa');
// Printed sheets (`MatchSheetsService.forEvent`): a tie carries its rubber labels, a singles match `rubbers: null`.
const SESSION = { id: 'ss1', eventId: 'e1', venueId: null, date: '2026-11-30', code: 'S1', name: null, nameEn: null, startTime: '08:00', endTime: null, tables: [{ tableId: 'tb1', code: 'T1', displayName: null, order: 1, umpire: null }], matchCount: 2 };
const SHEET_EVENT = { id: 'e1', name: 'Giải QA', nameEn: null, timezone: 'Asia/Ho_Chi_Minh' };
const RUBBER_LABELS = PRESET.rubbers.map((r, i) => ({ number: i + 1, label: `${r.side1.join('')} – ${r.side2.join('')}` }));
const sheet = (matchNo, rubbers, bestOf = 5) => ({
  matchId: `m${matchNo}`, matchNo, sessionCode: 'S1', sessionDate: '2026-11-30', tableCode: 'T1', tableName: null, orderInSession: matchNo - 6, umpireName: null, scheduledAt: null,
  subEventCode: rubbers ? 'MT' : 'MS', subEventName: null, roundCode: 'G1', roundNumber: 1, groupCode: 'A', bestOf, pointsPerGame: 11, winBy: 2,
  side1: { name: rubbers ? 'CLB Hà Nội' : 'An Nguyễn', club: '' }, side2: { name: rubbers ? 'CLB Sài Gòn' : 'Bình Trần', club: '' }, rubbers,
});

/** Server state of tie t1: preset, line-ups, rubber rows (number -> row), tie status and version. */
export const tieState = (patch = {}) => ({ format: 'FIVE_SINGLES', version: 3, status: 'SCHEDULED', lineup: { side1: {}, side2: {} }, rubbers: {}, canEnter: true, umpire: null, ...patch });
export const won = (winnerSide, games) => ({ status: 'OFFICIAL', resultType: 'NORMAL', winnerSide, games1: winnerSide === 1 ? 3 : 0, games2: winnerSide === 1 ? 0 : 3, games });
export const g = (score1, score2) => ({ score1, score2 });
const lineupRows = (lineup) => [1, 2].flatMap((side) => Object.entries(lineup[`side${side}`]).map(([slot, playerId]) => ({ side, slot, playerId })));
const nameOf = (id) => [...ROSTER1, ...ROSTER2].find((m) => m.playerId === id)?.fullName ?? '';

const rowsOf = (s) => Object.entries(s.rubbers).map(([number, row]) => ({ number: Number(number), ...row }));

function tieView(s) {
  const preset = presetOf(s);
  const rows = rowsOf(s);
  const score = tieScore(rows, preset.rubbers.length, { tieOfficial: s.status === 'OFFICIAL' });
  const started = new Set(rows.filter((r) => r.status !== 'SCHEDULED').map((r) => r.number));
  const locked = (side) => (side === 1 ? preset.side1Slots : preset.side2Slots).filter((slot) => slotsUsedBy(preset, side, slot).some((n) => started.has(n)));
  const rubbers = preset.rubbers.map((template, index) => {
    const number = index + 1;
    const row = s.rubbers[number];
    const players = rubberPlayerIds(preset, lineupRows(s.lineup), number);
    const named = (ids) => (ids ?? []).map((id) => ({ id, name: nameOf(id) }));
    return {
      number, kind: template.kind, side1Slots: [...template.side1], side2Slots: [...template.side2], side1Players: named(players.side1), side2Players: named(players.side2),
      state: score.states[number] ?? 'SCHEDULED', resultType: row?.resultType ?? null, winnerSide: row?.winnerSide ?? null, games1: row?.games1 ?? null, games2: row?.games2 ?? null, games: row?.games ?? [],
    };
  });
  return {
    format: preset.code, majority: tieMajority(preset.rubbers.length), score1: score.score1, score2: score.score2, nextRubber: score.nextRubber,
    lineup: s.lineup, lockedSlots: { side1: locked(1), side2: locked(2) }, rosters: { side1: ROSTER1, side2: ROSTER2 }, rubbers,
  };
}

/** GET /admin/matches/t1 as `toMatchDetail` writes it for a tie. */
export function detailOf(s) {
  const tie = tieView(s);
  const confirmed = Object.values(s.rubbers).some((r) => r.status === 'OFFICIAL');
  return {
    id: 't1', matchNo: 7, eventId: 'e1', subEventId: 's1', subEventCode: 'MT', subEventName: 'Đồng đội nam', discipline: { id: 'd1', code: 'MT', name: 'Đồng đội nam', colorHex: null }, isTie: true,
    drawKind: 'GROUP', roundCode: 'G1', roundNumber: 1, groupCode: 'A', status: s.status, resultType: s.status === 'OFFICIAL' ? 'NORMAL' : null,
    winnerSide: s.status === 'OFFICIAL' ? (tie.score1 > tie.score2 ? 1 : 2) : null, games1: confirmed ? tie.score1 : null, games2: confirmed ? tie.score2 : null,
    side1: team('e-a', 'CLB Hà Nội', ROSTER1), side2: team('e-b', 'CLB Sài Gòn', ROSTER2), ready: true, version: s.version, sessionId: 'ss1', sessionCode: 'S1', tableId: 'tb1', tableCode: 'T1',
    tableName: null, orderInSession: 1, scheduledAt: null, startedAt: null, officialAt: null, scheduleVersion: 1, umpire: s.umpire, canEnter: s.canEnter,
    games: [], format: fmt(5), officialBy: null, amendedAt: null, amendedBy: null, tie,
  };
}

const winnerOf = (games) => (games.filter((x) => x.score1 > x.score2).length > games.length / 2 ? 1 : 2);

/** PUT lineup / rubbers/:n as the API answers them (version, locked slots, order, decision). */
function write(s, kind, number, body) {
  if (body.expectedVersion !== s.version) return VERSION_CONFLICT;
  if (kind === 'lineup') {
    if (s.status === 'OFFICIAL') return TIE_DECIDED;
    const side = `side${body.side}`;
    const slot = tieView(s).lockedSlots[side].find((item) => s.lineup[side][item] !== body.slots[item]);
    if (slot) return refusal('LINEUP_SLOT_LOCKED', `Vị trí ${slot} đã thi đấu, không đổi VĐV được`, { fields: { [`slots.${slot}`]: 'Đã thi đấu' } });
    s.lineup = { ...s.lineup, [side]: body.slots };
  } else {
    // Order of the API checks: decided tie, line-up of this rubber, earlier rubbers official.
    const decided = tieScore(rowsOf(s), presetOf(s).rubbers.length).decidedSide;
    if (s.status === 'OFFICIAL' || (decided && s.rubbers[number]?.status !== 'OFFICIAL')) return TIE_DECIDED;
    const players = rubberPlayerIds(presetOf(s), lineupRows(s.lineup), number);
    if (!players.side1 || !players.side2) return refusal('LINEUP_MISSING', `Chưa đủ đội hình cho trận con ${number}`);
    for (let earlier = 1; earlier < number; earlier++) if (s.rubbers[earlier]?.status !== 'OFFICIAL') return refusal('RUBBER_OUT_OF_ORDER', `Chốt trận con ${earlier} trước`);
    const winnerSide = body.winnerSide ?? winnerOf(body.games);
    const wins = (side) => body.games.filter((x) => (side === 1 ? x.score1 > x.score2 : x.score2 > x.score1)).length;
    s.rubbers[number] = body.confirm ? { status: 'OFFICIAL', resultType: body.resultType, winnerSide, games1: wins(1), games2: wins(2), games: body.games } : { status: 'LIVE', resultType: null, winnerSide: null, games1: null, games2: null, games: body.games };
    if (tieView(s).nextRubber === null && body.confirm) s.status = 'OFFICIAL';
    else if (s.status === 'SCHEDULED') s.status = 'LIVE';
  }
  s.version += 1;
  return { json: { data: detailOf(s) } };
}

/** Opens /results on tie t1 as `role` (`bestOf`: games per rubber on the printed sheets); `override(kind, body, server)` may answer a write instead of the mock server. */
export async function openTie(width, { role = 'ADMIN', state = tieState(), override, url = '/results?event=e1&match=t1', bestOf = 5 } = {}) {
  const context = await harness.browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 600, hasTouch: width < 600 });
  const page = await context.newPage();
  const server = { state, writes: [], errors: [] };
  page.on('pageerror', (error) => server.errors.push(error.message));
  const me = { id: 'u-lan', name: 'Lan', email: 'lan@example.test', role, permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } };
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.replace('/api/v1', '');
    if (endpoint === '/auth/me') return route.fulfill({ json: { data: me } });
    if (endpoint === '/admin/events') return route.fulfill({ json: { data: [EVENT], total: 1 } });
    if (endpoint === '/admin/events/e1') return route.fulfill({ json: { data: EVENT } });
    if (endpoint === '/admin/officials') return route.fulfill({ json: { data: [] } });
    if (endpoint === '/admin/events/e1/sessions') return route.fulfill({ json: { data: [SESSION] } });
    if (endpoint === '/admin/events/e1/match-sheets') return route.fulfill({ json: { data: { event: SHEET_EVENT, sheets: [sheet(7, RUBBER_LABELS, bestOf), sheet(8, null)], truncated: false } } });
    if (endpoint === '/admin/events/e1/matches') {
      const { games: _g, format: _f, officialBy: _o, amendedAt: _a, amendedBy: _b, tie: _t, ...row } = detailOf(server.state);
      return route.fulfill({ json: { data: [row], total: 1, page: 1, pageSize: 20, truncated: false } });
    }
    if (endpoint === '/admin/matches/t1' && request.method() === 'GET') return route.fulfill({ json: { data: detailOf(server.state) } });
    const target = endpoint.match(/^\/admin\/matches\/t1\/(lineup|rubbers\/(\d))$/);
    if (!target || request.method() !== 'PUT') return route.fulfill({ json: { data: [], total: 0 } });
    const kind = target[1] === 'lineup' ? 'lineup' : 'rubber';
    const body = request.postDataJSON();
    server.writes.push({ kind, number: target[2] ? Number(target[2]) : null, body });
    return route.fulfill((await override?.(kind, body, server)) ?? write(server.state, kind, Number(target[2]), body));
  });
  await page.goto(`${harness.origin}${url}`);
  return { page, context, server };
}
