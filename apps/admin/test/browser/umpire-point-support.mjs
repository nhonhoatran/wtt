// Shared fake of the live point API for the umpire point-scoring browser tests. Its rules are the engine's own reducer
// (liveGameState / decided) plus the server's seq, clientKey and game checks; the real service is covered by the 04c-1 e2e specs.
import { decided, liveGameState } from '@kamito/competition-engine';
import { harness as phoneHarness } from './phone-score-entry-support.mjs';

export const FORMAT = { bestOf: 3, pointsPerGame: 11, winBy: 2 };
const ME = { id: 'u-lan', name: 'Lan', email: 'lan@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } };
const side = (id, displayName) => ({ id, displayName, players: [] });
const MATCH = { id: 'm1', matchNo: 7, eventId: 'e1', subEventId: 's1', subEventCode: 'MS', subEventName: 'Đơn nam', tableId: 't1', tableCode: 'T1', tableName: 'Bàn 1', drawKind: 'MAIN', roundCode: 'R1', groupCode: null, resultType: null, winnerSide: null, games1: null, games2: null, side1: side('a', 'An Nguyễn'), side2: side('b', 'Bình Trần'), ready: true, canEnter: true, format: { name: 'BO3', ...FORMAT } };

export function fakeServer() {
  // `lockAfterFinish` mirrors the production default (on); a spec about the off behaviour sets it false. `loseAnswers`: the next n POSTs are applied but their answer never arrives (a timeout after the commit). `forbid`: the umpire was unassigned.
  const s = { log: [], keys: new Set(), status: 'LIVE', version: 3, posts: [], confirms: [], loseAnswers: 0, forbid: false, offline: false, finishedAt: null, finishCalls: [], lockAfterFinish: true };
  const lastSeq = () => s.log.reduce((max, e) => Math.max(max, e.seq), 0);
  const games = () => {
    const out = [];
    for (let n = 1; n <= 15; n += 1) {
      const g = liveGameState(s.log, n, FORMAT);
      if (!g.gameOver) break;
      out.push({ number: n, score1: g.score1, score2: g.score2 });
    }
    return out;
  };
  const state = () => {
    const done = games();
    const isDecided = decided(done, FORMAT).decided;
    const current = isDecided ? null : liveGameState(s.log, done.length + 1, FORMAT);
    return { mode: 'POINT', status: s.status, version: s.version, format: FORMAT, games: done, current: current && { gameNo: current.gameNo, score1: current.score1, score2: current.score2 }, lastSeq: lastSeq(), decided: isDecided, recentKeys: s.log.filter((e) => !e.clientKey.startsWith('desk:')).map((e) => e.clientKey), canEnter: s.status !== 'OFFICIAL', finishedAt: s.finishedAt, ...(s.lockAfterFinish && { lockedAfterFinish: true }) };
  };
  const conflict = () => ({ status: 409, json: { error: { code: 'POINT_SEQ_CONFLICT', message: 'Tỷ số đã thay đổi', state: state() } } });
  // All or nothing per batch, like the real service: a refused item rolls back the items before it.
  const post = (items) => {
    s.posts.push(items.map((i) => i.clientKey));
    const saved = { log: structuredClone(s.log), keys: new Set(s.keys) };
    const answer = apply(items);
    if (answer.status) Object.assign(s, saved);
    return answer;
  };
  const apply = (items) => {
    for (const item of items) {
      if (s.keys.has(item.clientKey)) continue;
      if (item.expectedSeq !== lastSeq()) return conflict();
      if (item.action !== 'UNDO' && s.lockAfterFinish && s.finishedAt && !decided(games(), FORMAT).decided) return { status: 409, json: { error: { code: 'MATCH_FINISHED', message: 'Trận đã được báo kết thúc', state: state() } } };
      if (item.action !== 'UNDO' && item.gameNo !== games().length + 1) return conflict();
      const seq = lastSeq() + 1;
      s.keys.add(item.clientKey);
      if (item.action === 'UNDO') {
        const target = [...s.log].reverse().find((e) => e.kind !== 'UNDO' && !e.undone);
        if (!target) return { status: 409, json: { error: { code: 'NOTHING_TO_UNDO', message: 'Không còn điểm để hoàn tác', state: state() } } };
        target.undone = true;
        s.log.push({ seq, gameNo: target.gameNo, kind: 'UNDO', clientKey: item.clientKey });
      } else {
        s.log.push({ seq, gameNo: item.gameNo, kind: item.action, side: item.side, score1: item.score1, score2: item.score2, clientKey: item.clientKey });
      }
    }
    return { json: { data: state() } };
  };
  /** The desk saves a score meanwhile: a SET row, like the API's desk sync. */
  const deskSet = (gameNo, score1, score2) => s.log.push({ seq: lastSeq() + 1, gameNo, kind: 'SET', score1, score2, clientKey: `desk:${lastSeq() + 1}` });
  return { s, state, post, deskSet, lastSeq, matchDetail: () => ({ ...MATCH, status: s.status, version: s.version, finishedAt: s.finishedAt, games: games() }) };
}

/** Cuts (or restores) the phone's network: the browser flag for the page itself, the fake for the routed API. */
export async function setNetwork(context, server, online) {
  server.s.offline = !online;
  await context.setOffline(!online);
}

export async function openUmpire(server, width = 390, { url = '/umpire/matches/m1' } = {}) {
  const context = await phoneHarness.browser.newContext({ viewport: { width, height: width === 360 ? 640 : 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.replace('/api/v1', '');
    // A fulfilled route never reaches the network, so context.setOffline alone would not fail it: the fake drops the request itself.
    if (server.s.offline) return route.abort('internetdisconnected');
    if (endpoint === '/auth/me') return route.fulfill({ json: { data: ME } });
    const denied = { status: 403, json: { error: { code: 'MATCH_NOT_ASSIGNED', message: 'Trận này không được phân cho bạn' } } };
    if (endpoint === '/admin/matches/m1/live') return server.s.forbid ? route.fulfill(denied) : route.fulfill({ json: { data: server.state() } });
    if (endpoint === '/admin/matches/m1/points') {
      if (server.s.forbid) return route.fulfill(denied);
      const answer = server.post(request.postDataJSON().items);
      if (server.s.loseAnswers > 0) {
        server.s.loseAnswers -= 1;
        return route.abort('failed');
      }
      return route.fulfill(answer);
    }
    if (endpoint === '/admin/matches/m1/finish') {
      server.s.finishCalls.push(request.method());
      server.s.finishedAt = request.method() === 'POST' ? '2026-12-08T09:00:00.000Z' : null;
      return route.fulfill({ json: { data: server.matchDetail() } });
    }
    if (endpoint === '/admin/matches/m1/confirm') {
      const body = request.postDataJSON();
      server.s.confirms.push(body);
      if (body.expectedVersion !== server.s.version) return route.fulfill({ status: 409, json: { error: { code: 'MATCH_VERSION_CONFLICT', message: 'conflict' } } });
      server.s.status = 'OFFICIAL';
      server.s.version += 1;
      return route.fulfill({ json: { data: server.matchDetail() } });
    }
    if (endpoint === '/admin/matches/m1') return route.fulfill({ json: { data: server.matchDetail() } });
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${phoneHarness.origin}${url}`);
  return { page, context, errors };
}

/** Position in the page, not the viewport: at 360x640 the page is 38px taller than the screen and a click may scroll it, which is not a layout shift. */
export async function pagePos(page, locator) {
  const box = await locator.boundingBox();
  return { ...box, y: box.y + (await page.evaluate(() => window.scrollY)) };
}
