// Mocked HTTP for the team entry specs, shaped like the real 31b API (entry-view, team-view, team-roster.service).
import { useHarness } from './request-foundation-support.mjs';

export { expect } from './request-foundation-support.mjs';
export const harness = useHarness();

export const FULL = 'Đội đã đủ 5 VĐV, tối đa của thể thức này';
export const lookup = { id: 'p9', code: 'P009', fullName: 'Lê Văn Cường', gender: 'MALE', birthYear: 1995, club: null };
const member = (id, fullName, extra = {}) => ({ playerId: id, fullName, code: `P${id}`, birthYear: 1990, gender: 'MALE', club: null, isCaptain: false, hasPlayed: false, ...extra });

/** The entry view of a team: `players` is the roster, `isCaptain` and `captainPlayerId` come from one column. */
function teamEntry(id, name, members, club = null, captainPlayerId = null) {
  const team = { id: `t-${id}`, slug: id, name, nameEn: null, club, captainPlayerId, members: members.map((m) => ({ ...m, isCaptain: m.playerId === captainPlayerId })) };
  return {
    id, subEventId: 's1', status: 'CONFIRMED', stage: 'MAIN', quotaType: 'DIRECT', seed: null, notes: null, eligibilityOverrideReason: null, rankingAtEntry: null, pointsAtEntry: null, createdAt: '2026-12-01T00:00:00Z',
    competitor: { id: `c-${id}`, type: 'TEAM', displayName: name, players: team.members.map((m) => ({ id: m.playerId, code: m.code, fullName: m.fullName, gender: m.gender, birthYear: m.birthYear, club: m.club })) },
    team,
  };
}
const subEvent = {
  id: 's1', code: 'MT', name: 'Đồng đội nam', format: 'KNOCKOUT', hasQualifying: false, hasThirdPlaceMatch: false, maxEntries: null, entryFeeVnd: 0, matchFormatId: 'mf', groupScoringRuleId: null, rankingListId: null, teamFormat: 'FIVE_SINGLES',
  discipline: { id: 'dt', code: 'MT', name: 'Đồng đội nam', competitorKind: 'TEAM', genderRule: 'MEN' }, category: null, matchFormat: { id: 'mf', name: 'BO5', bestOf: 5, pointsPerGame: 11, winBy: 2 }, groupScoringRule: null, rankingList: null,
};
const disciplines = [
  { id: 'dt', code: 'MT', name: 'Đồng đội nam', competitorKind: 'TEAM', genderRule: 'MEN', isActive: true },
  { id: 'ds', code: 'MS', name: 'Đơn nam', competitorKind: 'SINGLES', genderRule: 'MEN', isActive: true },
];

const me = (role) => ({ data: { id: 'a', name: 'QA', email: 'qa@example.test', role, permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } } });
export const refuse = (status, code, message, extra = {}) => ({ status, json: { error: { code, message, ...extra } } });

/** Applies a roster write to the stored entry like the API does; `state.refuse(method, action, body)` may answer first. */
function rosterWrite(state, method, entryId, action, playerId, body) {
  const entry = state.entries.find((row) => row.id === entryId);
  const team = entry.team;
  const refused = state.refuse?.(method, action, body);
  if (refused) return refused;
  let members = team.members;
  let captain = team.captainPlayerId;
  let name = team.name;
  let club = team.club;
  if (action === 'team-members' && method === 'POST') members = [...members, member(lookup.id, lookup.fullName)];
  if (action === 'team-members' && method === 'DELETE') {
    members = members.filter((m) => m.playerId !== playerId);
    if (captain === playerId) captain = null;
  }
  if (action === 'team-captain') captain = body.playerId;
  if (action === 'team') ({ name, club } = { name: body.name ?? name, club: body.club === undefined ? club : body.club });
  const next = teamEntry(entryId, name, members, club, captain);
  state.entries = state.entries.map((row) => (row.id === entryId ? next : row));
  return { status: method === 'POST' ? 201 : 200, json: { data: action === 'team' ? next : next.team } };
}

export async function open(path, { role = 'ADMIN' } = {}) {
  const page = await harness.browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const state = {
    errors: [], writes: [], refuse: null,
    entries: [teamEntry('e1', 'Hà Nội A', [member('1', 'Nguyễn Văn An'), member('2', 'Trần Văn Bình', { hasPlayed: true })], 'CLB Hà Nội', '1')],
  };
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.replace('/api/v1', '');
    const method = request.method();
    if (endpoint === '/auth/me') return route.fulfill({ json: me(role) });
    if (endpoint === '/admin/events/e1/sub-events') return route.fulfill({ json: { data: [subEvent] } });
    if (endpoint === '/admin/events/e1/entry-counts') return route.fulfill({ json: { data: [{ subEventId: 's1', confirmed: state.entries.length, withdrawn: 0, seeded: 0 }] } });
    if (endpoint === '/admin/sub-events/s1/entries') return route.fulfill({ json: { data: state.entries, total: state.entries.length } });
    if (endpoint === '/admin/players/lookup') return route.fulfill({ json: { data: [lookup] } });
    if (endpoint === '/admin/disciplines') return route.fulfill({ json: { data: disciplines, total: disciplines.length } });
    if (method === 'GET') return route.fulfill({ json: { data: [], total: 0 } });
    const body = request.postDataJSON?.() ?? null;
    state.writes.push({ method, endpoint, body });
    if (endpoint === '/admin/sub-events/s1/team-entries') {
      const created = teamEntry('e2', body.name, [], body.club);
      state.entries.push(created);
      return route.fulfill({ status: 201, json: { data: created } });
    }
    const [, entryId, action, playerId] = endpoint.match(/^\/admin\/entries\/([^/]+)\/([a-z-]+)\/?([^/]*)$/) ?? [];
    if (entryId) return route.fulfill(rosterWrite(state, method, entryId, action, playerId, body));
    return route.fulfill({ status: 201, json: { data: {} } });
  });
  await page.goto(`${harness.origin}${path}`);
  return { page, state };
}

// antd's a11y listbox is hidden; the visible option row is what a person clicks.
export const lookupOption = (page) => page.locator('.ant-select-item-option').filter({ hasText: 'Lê Văn Cường' });
export const rosterDialog = (page, team) => page.getByRole('dialog').filter({ hasText: `Thành viên · ${team}` });
export const ENTRIES = '/test/browser/team-entries.html?case=entries';

/** Types in the roster dialog's lookup and picks the one lookup player. */
export async function pickLookupPlayer(dialog, page) {
  await dialog.getByRole('combobox', { name: 'Thêm VĐV vào đội' }).fill('Cường');
  await lookupOption(page).click();
}
