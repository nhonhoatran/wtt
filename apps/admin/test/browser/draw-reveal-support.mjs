// Mocked HTTP + data of the draw reveal browser specs (the page and the draw panel button).
import { buildBracketReveal, buildGroupReveal } from '../../src/pages/draw-reveal/draw-reveal-plan.ts';


const EVENT = { id: 'e1', name: 'Giải QA', slug: 'giai-qa', lifecycle: 'ONGOING', publishStatus: 'DRAFT', isCancelled: false, eventType: { id: 'et', name: 'Giải', colorHex: null, tier: { colorHex: '#123456' } }, venue: null, bannerMedia: null, _count: { subEvents: 2 }, timezone: 'Asia/Ho_Chi_Minh', startDate: '2026-11-30', endDate: '2026-12-01' };
const PROGRESS = { subEvents: 2, entries: { confirmed: 0, subEventsReady: 0 }, draws: { subEventsDone: 0, subEventsStarted: 0, total: 0 }, matches: { total: 0, scheduled: 0, official: 0 } };

const subEvent = (id, code, name, format) => ({
  id, code, name, format, hasQualifying: false, hasThirdPlaceMatch: false, maxEntries: null, entryFeeVnd: 0, matchFormatId: 'mf', groupScoringRuleId: null, rankingListId: null,
  discipline: { id: `d-${id}`, code, name, competitorKind: 'SINGLES', genderRule: 'MEN' }, category: null,
  matchFormat: { id: 'mf', name: 'BO3', bestOf: 3, pointsPerGame: 21, winBy: 2 }, groupScoringRule: null, rankingList: null,
});

const entry = (id, name, seed, club) => ({ id, seed, status: 'CONFIRMED', stage: 'MAIN', type: 'SINGLES', displayName: name, players: [{ id: `${id}-p`, fullName: name, club }] });
const draft = (id, kind, subEventId, version, status = 'DRAFT') => ({ id, kind, status, locked: false, version, subEventId, size: null, seedCount: 0, qualifierCount: null, groupCount: null, advancePerGroup: null, publishedAt: null });

/** 4 groups x 4 rows; the four seeds sit in row 1. */
export function groupsView(version, revealScreen) {
  const groups = ['A', 'B', 'C', 'D'].map((code, g) => ({
    id: `g${code}`, code, order: g, version: 1, standings: [], matches: [],
    members: [1, 2, 3, 4].map((slot) => {
      const e = entry(`${code}${slot}`, `VĐV ${code}${slot}`, slot === 1 ? g + 1 : null, `CLB ${code}`);
      return { entryId: e.id, slot, entry: e };
    }),
  }));
  return { ...draft('dG', 'GROUP', 's1', version), groupCount: 4, advancePerGroup: 2, revealScreen, groups, bestPlaced: null };
}

/** Bracket of 16: 13 entries (3 seeds), BYE on 2, 7 and 10. `shift` swaps two names so a refetch shows a different result. */
export function bracketView(drawId, version, status, revealScreen, shift = false, small = false) {
  const positions = [];
  let n = 0;
  for (let position = 1; position <= (small ? 8 : 16); position++) {
    if ([2, 7, 10].includes(position)) { positions.push({ id: `p${position}`, section: '1', position, source: 'BYE', sourceRef: null, entry: null }); continue; }
    n += 1;
    const label = shift && n === 1 ? 'VĐV 2' : shift && n === 2 ? 'VĐV 1' : `VĐV ${n}`;
    positions.push({ id: `p${position}`, section: '1', position, source: 'ENTRY', sourceRef: null, entry: entry(`k${n}`, label, n <= 3 ? n : null, `CLB ${n}`) });
  }
  return { ...draft(drawId, 'MAIN', 's2', version, status), size: 16, seedCount: 3, revealScreen, positions, rounds: [], matches: [] };
}

/** MAIN draw fed by groups that were not placed yet: no balls. */
const emptyMain = (revealScreen) => ({ ...draft('dE', 'MAIN', 's1', 1), size: 4, revealScreen, positions: [1, 2, 3, 4].map((position) => ({ id: `q${position}`, section: '1', position, source: 'GROUP_PLACE', sourceRef: null, entry: null })), rounds: [], matches: [] });

export async function open(harness, path, { revealScreen = true, viewport = { width: 1440, height: 900 }, reducedMotion, revealOptions } = {}) {
  const page = await harness.browser.newPage({ viewport, ...(reducedMotion && { reducedMotion }) });
  const state = { errors: [], revealScreen, revealOptions, groupsVersion: 1, mainVersion: 1, mainShift: false, mainSmall: false, writes: 0 };
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    if (request.method() !== 'GET') state.writes += 1;
    const endpoint = new URL(request.url()).pathname.replace('/api/v1', '');
    const reply = (data) => route.fulfill({ json: { data } });
    if (endpoint === '/auth/me') return reply({ id: 'a', name: 'QA', email: 'qa@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'Giải VTTF', en: 'VTTF' } });
    if (endpoint === '/admin/events/e1') return reply(EVENT);
    if (endpoint === '/admin/events/e1/progress') return reply(PROGRESS);
    if (endpoint === '/admin/events/e1/sub-events') return reply([subEvent('s1', 'MS', 'Đơn nam', 'GROUP_KNOCKOUT'), subEvent('s2', 'WS', 'Đơn nữ', 'KNOCKOUT')]);
    if (endpoint === '/admin/events/e1/draws') {
      return reply([
        { subEventId: 's1', code: 'MS', name: 'Đơn nam', format: 'GROUP_KNOCKOUT', hasQualifying: false, draws: [{ id: 'dG', kind: 'GROUP', status: 'DRAFT', locked: false, version: state.groupsVersion }, { id: 'dE', kind: 'MAIN', status: 'DRAFT', locked: false, version: 1 }] },
        { subEventId: 's2', code: 'WS', name: 'Đơn nữ', format: 'KNOCKOUT', hasQualifying: false, draws: [{ id: 'dM', kind: 'MAIN', status: 'PUBLISHED', locked: false, version: state.mainVersion }] },
      ]);
    }
    // `revealOptions` undefined = the API of before lane G (no field): the page must still open light.
    const withOptions = (view) => (state.revealOptions ? { ...view, revealOptions: state.revealOptions } : view);
    if (endpoint === '/admin/draws/dG/groups') return reply(withOptions(groupsView(state.groupsVersion, state.revealScreen)));
    if (endpoint === '/admin/draws/dE/bracket') return reply(emptyMain(state.revealScreen));
    if (endpoint === '/admin/draws/dM/bracket') return reply(withOptions(bracketView('dM', state.mainVersion, 'PUBLISHED', state.revealScreen, state.mainShift, state.mainSmall)));
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}${path}`);
  return { page, state };
}

export const placed = (page) => page.locator('[data-slot] strong');
export const groupPlan = () => buildGroupReveal(groupsView(1, true));
export const bracketPlan = () => buildBracketReveal(bracketView('dM', 1, 'PUBLISHED', true));
export const REVEAL_G = '/events/e1/draws/dG/reveal';
export const REVEAL_M = '/events/e1/draws/dM/reveal';

