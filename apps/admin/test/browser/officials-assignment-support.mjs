// Shared fixtures and routes of the officials browser specs: real admin routes, Playwright routes stand in for the HTTP server only.
const ZONE = 'Asia/Ho_Chi_Minh';
const ME = { id: 'admin', name: 'Browser QA', email: 'browser@example.test', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } };
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const EVENT = () => ({
  id: 'e1', slug: 'giai-qa', name: 'Giải QA', nameEn: null, shortName: null, eventTypeId: 't1', venueId: null, city: null, startDate: today(), endDate: today(), timezone: ZONE,
  publishStatus: 'PUBLISHED', isCancelled: false, isFeatured: false, ticketUrl: null, showTicket: false, presentedBy: null, chiefRefereeName: null, bannerMediaId: null, summary: null, summaryEn: null,
  infoBody: null, infoBodyEn: null, showInfoTab: true, updatedAt: '2026-11-30T00:00:00.000Z', lifecycle: 'ONGOING',
  eventType: { id: 't1', name: 'Giải mở rộng', colorHex: null, tier: { colorHex: '#1677ff' } }, venue: null, bannerMedia: null, _count: { subEvents: 1 },
});
const PROGRESS = { subEvents: 1, entries: { confirmed: 8, subEventsReady: 1 }, draws: { subEventsDone: 1, subEventsStarted: 1, total: 1 }, matches: { total: 1, scheduled: 1, official: 0 } };
const side = (id, name) => ({ id, displayName: name, seed: null, players: [{ id: `p-${id}`, fullName: name, club: null }] });
const MATCH = {
  id: 'm1', matchNo: 1, eventId: 'e1', subEventId: 's1', subEventCode: 'MS', subEventName: null, drawKind: 'MAIN', roundCode: 'R16', roundNumber: 1, groupCode: null, status: 'SCHEDULED', resultType: null,
  winnerSide: null, games1: null, games2: null, side1: side('a1', 'Vận động viên A1'), side2: side('b1', 'Vận động viên B1'), ready: true, version: 1, sessionId: 'ss1', tableId: 't1', tableCode: 'T1',
  tableName: null, orderInSession: 1, scheduledAt: null, startedAt: null,
};
export const OFFICIALS = [{ id: 'u1', name: 'Trọng tài An', role: 'UMPIRE' }, { id: 'u2', name: 'Tổng Bình', role: 'CHIEF_REFEREE' }];
export const USERS = ['ADMIN', 'RESULTS_OPERATOR', 'UMPIRE', 'CHIEF_REFEREE'].map((role, i) => ({
  id: `x${i}`, email: `${role.toLowerCase()}@example.test`, name: `Người ${i}`, role, isActive: true, mustChangePassword: false, tempPasswordExpiresAt: null, lastLoginAt: null, createdAt: '2026-11-01T00:00:00.000Z',
}));
export const sheet = (n, umpireName) => ({
  matchId: `m${n}`, matchNo: n, sessionCode: 'S1', tableCode: 'T1', tableName: null, scheduledAt: null, subEventCode: 'MS', subEventName: null, roundCode: 'R1', roundNumber: 1, groupCode: null,
  umpireName, bestOf: 5, pointsPerGame: 11, winBy: 2, side1: { name: 'An Nguyễn', club: 'CLB A' }, side2: { name: 'Bình Trần', club: 'CLB B' },
});

/**
 * `put` decides the PUT reply (default: assign and return the session); `officialsFail` makes the lookup answer 500 that many times;
 * `clock` installs the fake clock (for the 15 s polls). `state.umpire` is what the server stores for T1.
 */
export async function open(harness, url, { role = 'ADMIN', put = null, officialsFail = 0, clock = false } = {}) {
  const context = await harness.browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const state = { errors: [], puts: [], patches: [], umpire: null, sessionReads: 0, officialsFail };
  const table = () => ({ tableId: 't1', code: 'T1', displayName: null, order: 1, umpire: state.umpire });
  const session = () => ({ id: 'ss1', eventId: 'e1', venueId: null, date: today(), code: 'S1', name: null, nameEn: null, startTime: '08:00', endTime: null, tables: [table()], matchCount: 1 });
  page.on('pageerror', (error) => state.errors.push(error.message));
  if (clock) await page.clock.install();
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.replace('/api/v1', '');
    if (endpoint === '/auth/me') return route.fulfill({ json: { data: { ...ME, role } } });
    if (endpoint === '/admin/events/e1' && request.method() === 'PATCH') {
      state.patches.push(request.postDataJSON());
      return route.fulfill({ json: { data: { ...EVENT(), ...request.postDataJSON() } } });
    }
    if (endpoint === '/admin/events/e1') return route.fulfill({ json: { data: EVENT() } });
    if (endpoint === '/admin/events/e1/progress') return route.fulfill({ json: { data: PROGRESS } });
    if (endpoint === '/admin/events/e1/sessions') {
      state.sessionReads += 1;
      return route.fulfill({ json: { data: [session()] } });
    }
    if (endpoint === '/admin/events/e1/matches') return route.fulfill({ json: { data: [MATCH], total: 1, page: 1, pageSize: 50, truncated: false } });
    if (endpoint === '/admin/media/config') return route.fulfill({ json: { data: { allowedTypes: ['image/png'], maxBytes: 1048576 } } });
    if (endpoint === '/admin/officials') {
      if (state.officialsFail > 0) {
        state.officialsFail -= 1;
        return route.fulfill({ status: 500, json: { error: { code: 'INTERNAL', message: 'Lỗi máy chủ' } } });
      }
      return route.fulfill({ json: { data: OFFICIALS } });
    }
    if (endpoint === '/admin/events/e1/sessions/ss1/tables/t1/umpire') {
      state.puts.push(request.postDataJSON());
      if (put) return route.fulfill(put);
      state.umpire = OFFICIALS.find((official) => official.id === request.postDataJSON().userId) ?? null;
      return route.fulfill({ json: { data: session() } });
    }
    if (endpoint === '/admin/users') return route.fulfill({ json: { data: USERS, total: USERS.length } });
    if (endpoint === '/admin/events/e1/players/p1') return route.fulfill({ json: { data: { player: { id: 'p1', code: 'KMT001', name: 'Nguyễn Văn An', gender: 'MALE', birthYear: 1990, club: null }, checkIn: null, entries: [], slots: [], openMatches: [] } } });
    if (endpoint === '/admin/events/e1/match-sheets') return route.fulfill({ json: { data: { event: { timezone: ZONE }, sheets: [sheet(1, 'Trọng tài An'), sheet(2, null)], truncated: false } } });
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}${url}`);
  return { page, context, state };
}

export const lane = (page) => page.getByRole('region', { name: 'T1', exact: true });
export const dialog = (page) => page.getByRole('dialog').filter({ hasText: 'Phân trọng tài · T1' });
export const assign = (page) => lane(page).getByRole('button', { name: 'Phân trọng tài', exact: true });
