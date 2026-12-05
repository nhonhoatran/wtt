// Mocked HTTP for the units specs, shaped like the real 02a API (units, player unit history, entry view with `unit`).
import { useHarness } from './request-foundation-support.mjs';

export { expect } from './request-foundation-support.mjs';
export const harness = useHarness();

export const AMBIGUOUS = 'ENTRY_UNIT_AMBIGUOUS';
export const AMBIGUOUS_TEXT = 'Cặp VĐV thuộc hai đơn vị khác nhau: hãy chọn đơn vị đăng ký cho cặp này';
export const HN = { id: 'u1', code: 'HANOI', name: 'Hà Nội', nameEn: null, kind: 'PROVINCE', isActive: true };
export const HCM = { id: 'u2', code: 'HCM', name: 'TP Hồ Chí Minh', nameEn: null, kind: 'PROVINCE', isActive: true };
const player = { id: 'p1', code: 'KMT001', fullName: 'Nguyễn Văn An', gender: 'MALE', birthYear: 1990, club: 'CLB A', mergedIntoId: null, mergedInto: null, pairCount: 0, isActive: true, unit: HN };
const lookup = { id: 'p9', code: 'P009', fullName: 'Lê Văn Cường', gender: 'MALE', birthYear: 1995, club: null, unit: HN };

const entry = (id, name, unit) => ({
  id, subEventId: 's1', status: 'CONFIRMED', stage: 'MAIN', quotaType: 'DIRECT', seed: null, notes: null, eligibilityOverrideReason: null, rankingAtEntry: null, pointsAtEntry: null, createdAt: '2026-12-01T00:00:00Z',
  competitor: { id: `c-${id}`, type: 'PLAYER', displayName: name, players: [{ id: `pl-${id}`, code: `P${id}`, fullName: name, gender: 'MALE', birthYear: 1990, club: null }] },
  team: null, unit,
});
const subEvent = {
  id: 's1', code: 'MS', name: 'Đơn nam', format: 'KNOCKOUT', hasQualifying: false, hasThirdPlaceMatch: false, maxEntries: null, entryFeeVnd: 0, matchFormatId: 'mf', groupScoringRuleId: null, rankingListId: null, teamFormat: null,
  discipline: { id: 'ds', code: 'MS', name: 'Đơn nam', competitorKind: 'SINGLES', genderRule: 'MEN' }, category: null, matchFormat: { id: 'mf', name: 'BO5', bestOf: 5, pointsPerGame: 11, winBy: 2 }, groupScoringRule: null, rankingList: null,
};
const me = { data: { id: 'a', name: 'QA', email: 'qa@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } } };
const refuse = (status, code, message, fields) => ({ status, json: { error: { code, message, ...(fields && { fields }) } } });

export async function open(path, { width = 1440, fail = null, stintsFail = false } = {}) {
  const page = await harness.browser.newPage({ viewport: { width, height: 1000 } });
  const state = {
    errors: [], writes: [], stintsDown: stintsFail, units: [HN, HCM],
    entries: [entry('e1', 'Nguyễn Văn An', HN), entry('e2', 'Trần Văn Bình', null)],
    stints: [{ id: 'st1', unit: HN, fromDate: '2024-01-01', toDate: null, note: null }],
  };
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const endpoint = url.pathname.replace('/api/v1', '');
    const method = request.method();
    if (endpoint === '/auth/me') return route.fulfill({ json: me });
    if (method !== 'GET') {
      const body = request.postDataJSON?.() ?? null;
      state.writes.push({ method, endpoint, body });
      const refused = fail?.(method, endpoint, body);
      if (refused) return route.fulfill(refuse(...refused));
      if (endpoint === '/admin/units') return route.fulfill({ status: 201, json: { data: { id: 'u3', ...body, isActive: true } } });
      if (endpoint === '/admin/players/p1/units') {
        state.stints = [{ id: 'st2', unit: HCM, fromDate: body.fromDate, toDate: null, note: body.note ?? null }, { ...state.stints[0], toDate: '2024-12-31' }];
        return route.fulfill({ status: 201, json: { data: state.stints[0] } });
      }
      if (endpoint === '/admin/sub-events/s1/entries') return route.fulfill({ status: 201, json: { data: entry('e3', 'Lê Văn Cường', null), warnings: [AMBIGUOUS] } });
      if (endpoint === '/admin/sub-events/s1/entries/fill-units') return route.fulfill({ json: { data: { filled: 1, ambiguous: [{ entryId: 'e9' }] } } });
      const patched = endpoint.match(/^\/admin\/entries\/([^/]+)$/);
      if (patched) {
        const unit = state.units.find((row) => row.id === body.unitId) ?? null;
        state.entries = state.entries.map((row) => (row.id === patched[1] ? { ...row, unit } : row));
        return route.fulfill({ json: { data: state.entries.find((row) => row.id === patched[1]) } });
      }
      return route.fulfill({ json: { data: {} } });
    }
    if (endpoint === '/admin/units') return route.fulfill({ json: { data: state.units, total: state.units.length } });
    if (endpoint.startsWith('/admin/units/')) return route.fulfill({ json: { data: state.units.find((row) => endpoint.endsWith(row.id)) } });
    if (endpoint === '/admin/media/config') return route.fulfill({ json: { data: { allowedTypes: ['image/png'], maxBytes: 1048576 } } });
    if (endpoint === '/admin/players/p1') return route.fulfill({ json: { data: player } });
    if (endpoint === '/admin/players/p1/units') {
      if (state.stintsDown) return route.fulfill(refuse(500, 'INTERNAL', 'boom'));
      return route.fulfill({ json: { data: state.stints } });
    }
    if (endpoint === '/admin/players/lookup') return route.fulfill({ json: { data: [lookup] } });
    if (endpoint === '/admin/events/e1/sub-events') return route.fulfill({ json: { data: [subEvent] } });
    if (endpoint === '/admin/events/e1/entry-counts') return route.fulfill({ json: { data: [{ subEventId: 's1', confirmed: state.entries.length, withdrawn: 0, seeded: 0 }] } });
    if (endpoint === '/admin/sub-events/s1/entries') return route.fulfill({ json: { data: state.entries, total: state.entries.length } });
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}${path}`);
  return { page, state };
}

export const ENTRIES = '/test/browser/units-and-entry-unit.html';
// The visible option row is what a person clicks; antd's a11y listbox is hidden.
export const option = (page, text) => page.locator('.ant-select-item-option').filter({ hasText: text });
