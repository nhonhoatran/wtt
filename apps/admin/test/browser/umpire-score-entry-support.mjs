// Shared mock of the admin API for the umpire score entry specs: one signed-in role over a mocked event (real response shapes).
import { detailOf, drawer, fmt, game, harness } from './phone-score-entry-support.mjs';

const EVENT = { id: 'e1', name: 'Giải QA', lifecycle: 'ONGOING', timezone: 'Asia/Ho_Chi_Minh', startDate: '2026-11-30' };
export const OFFICIALS = [{ id: 'u-lan', name: 'Lan', role: 'UMPIRE' }, { id: 'u-minh', name: 'Minh', role: 'UMPIRE' }];
export const NOT_MINE = { status: 403, json: { error: { code: 'MATCH_NOT_ASSIGNED', message: 'Trận này không được phân cho bạn' } } };
export const own = { id: 'u-lan', name: 'Lan', source: 'MATCH' };
export const official = (patch) => detailOf({ status: 'OFFICIAL', format: fmt(3), resultType: 'NORMAL', winnerSide: 1, games1: 2, games2: 0, games: [game(1, 11, 9), game(2, 11, 7)], officialAt: '2026-12-01T07:05:00.000Z', officialBy: { name: 'An' }, amendedAt: null, amendedBy: null, ...patch });

/** One signed-in role over a mocked event; `details` by id, `list` picks the rows the (scoped) list returns. */
export async function openAs(role, width, { details = { m1: detailOf({ umpire: own, canEnter: true }) }, list, write, url = '/results?event=e1&match=m1', preview } = {}) {
  const context = await harness.browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 600, hasTouch: width < 600 });
  const page = await context.newPage();
  const server = { details, listUrls: [], writes: [], errors: [] };
  page.on('pageerror', (error) => server.errors.push(error.message));
  const me = { id: 'u-lan', name: 'Lan', email: 'lan@example.test', role, permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } };
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    const endpoint = pathname.replace('/api/v1', '');
    if (endpoint === '/auth/me') return route.fulfill({ json: { data: me } });
    if (endpoint === '/admin/events') return route.fulfill({ json: { data: [EVENT], total: 1 } });
    if (endpoint === '/admin/events/e1') return route.fulfill({ json: { data: EVENT } });
    if (endpoint === '/admin/officials') return route.fulfill({ json: { data: OFFICIALS } });
    if (endpoint === '/admin/events/e1/matches') {
      server.listUrls.push(searchParams);
      const rows = (list ?? Object.keys(server.details)).map((id) => ({ ...server.details[id], games: undefined, format: undefined }));
      return route.fulfill({ json: { data: rows, total: rows.length } });
    }
    const target = endpoint.match(/^\/admin\/matches\/(m\d)(?:\/([a-z-]+))?$/);
    if (!target) return route.fulfill({ json: { data: [], total: 0 } });
    const [, id, action] = target;
    const current = server.details[id];
    if (!action) return route.fulfill({ json: { data: current } });
    if (action === 'reopen-preview') return route.fulfill({ json: { data: preview ?? { affected: [], blocking: [] } } });
    const body = request.postDataJSON();
    server.writes.push({ id, action, method: request.method(), body });
    if (action === 'umpire') {
      // Like the API: assigning an umpire does not move the match version.
      const picked = OFFICIALS.find((item) => item.id === body.userId);
      server.details[id] = { ...current, umpire: picked ? { id: picked.id, name: picked.name, source: 'MATCH' } : null };
      return route.fulfill({ json: { data: server.details[id] } });
    }
    const custom = await write?.(action, body, server, id);
    if (custom) return route.fulfill(custom);
    const games = (body.games ?? []).map((item, i) => ({ number: i + 1, score1: item.score1, score2: item.score2 }));
    const done = action === 'confirm' ? { status: 'OFFICIAL', resultType: 'NORMAL', winnerSide: 1, games1: 2, games2: 0 } : { status: 'LIVE' };
    server.details[id] = { ...current, ...done, games: action === 'start' ? current.games : games, version: current.version + 1 };
    return route.fulfill({ json: { data: server.details[id] } });
  });
  await page.goto(`${harness.origin}${url}`);
  return { page, context, server };
}

export const field = (page) => drawer(page).getByRole('combobox', { name: 'Trọng tài' });
export const choose = (page, text) => page.locator('.ant-select-item-option', { hasText: text }).click();
