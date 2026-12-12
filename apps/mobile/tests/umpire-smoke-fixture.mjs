import { randomUUID } from 'node:crypto';
import { checkGame, currentGameOf, decided, finishedGames, isPlayableScore, liveGameState,
  validateMatchScore, validateProgressGames } from '../../../packages/competition-engine/dist/index.js';
import { livePointsBody } from '../../../packages/shared/dist/live-scoring-contract.js';

// Simulated HTTP backend only. Envelopes/methods mirror the mobile API integration specs.
export const IDS = { game: '10000000-0000-4000-8000-000000000001', point: '10000000-0000-4000-8000-000000000002',
  other: '10000000-0000-4000-8000-000000000003', a: '20000000-0000-4000-8000-000000000001', b: '20000000-0000-4000-8000-000000000002' };
export const PEOPLE = ['Nguyễn Văn An', 'Trần Minh Bình'];
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, x-kamito-background',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Expose-Headers': 'Retry-After', 'Cache-Control': 'no-store' };
const permissions = ['matches.list', 'matches.read', 'matches.update', 'matches.confirm'];
const deny = (status, code, state) => { throw { status, code, state }; };
const user = (id, temporary = false) => ({ id: IDS[id], name: `Fixture umpire ${id.toUpperCase()}`,
  email: `${id}@umpire.test`, role: 'UMPIRE', mustChangePassword: temporary, permissions });
const match = (id, matchNo, mode) => ({ id, matchNo, mode, log: [], eventId: '30000000-0000-4000-8000-000000000001',
  eventName: 'Mobile UI fixture tournament', eventTimezone: 'Asia/Ho_Chi_Minh', subEventName: 'Men singles',
  status: mode === 'GAME' ? 'SCHEDULED' : 'LIVE', isTie: false, ready: true, canEnter: true, version: 1,
  side1: { id: randomUUID(), displayName: PEOPLE[0] }, side2: { id: randomUUID(), displayName: PEOPLE[1] },
  games1: 0, games2: 0, tableName: 'Table 1', scheduledAt: '2026-12-11T09:00:00.000Z', finishedAt: null,
  resultType: null, games: [], format: { bestOf: 3, pointsPerGame: 11, winBy: 2 } });
const detail = ({ mode: _mode, log: _log, ...value }) => structuredClone(value);
function live(m) {
  const done = finishedGames(m.games, m.format);
  const next = m.status === 'OFFICIAL' ? null : currentGameOf(done, m.format);
  const current = next && liveGameState(m.log, next.gameNo, m.format);
  return { mode: m.mode, status: m.status, version: m.version, format: m.format, games: done.map((g, i) => ({ number: i + 1, ...g })),
    current: current ? { gameNo: current.gameNo, score1: current.score1, score2: current.score2 } : null,
    lastSeq: m.log.at(-1)?.seq ?? 0, recentKeys: m.log.slice(-200).map((item) => item.clientKey),
    decided: decided(done, m.format).decided, canEnter: m.mode === 'POINT' && m.status !== 'OFFICIAL',
    finishedAt: m.finishedAt, lockedAfterFinish: true };
}
function points(m, raw) {
  const parsed = livePointsBody.safeParse(raw);
  if (!parsed.success) deny(422, 'VALIDATION_FAILED');
  const initial = live(m);
  for (const item of parsed.data.items) {
    if (m.log.some((row) => row.clientKey === item.clientKey)) continue;
    const state = live(m);
    if (item.expectedSeq !== state.lastSeq) deny(409, 'POINT_SEQ_CONFLICT', initial);
    if (m.status === 'OFFICIAL') deny(409, 'MATCH_STATE_INVALID', initial);
    if (item.action !== 'UNDO' && m.finishedAt && !state.decided) deny(409, 'MATCH_FINISHED', initial);
    if (item.action !== 'UNDO' && (state.decided || item.gameNo !== state.current?.gameNo)) deny(409, 'POINT_SEQ_CONFLICT', initial);
    const entry = { ...item, seq: state.lastSeq + 1, kind: item.action };
    if (item.action === 'UNDO') {
      const target = m.log.findLast((row) => row.kind !== 'UNDO' && !row.undone);
      if (!target) deny(409, 'NOTHING_TO_UNDO', initial);
      target.undone = true; entry.gameNo = target.gameNo;
      m.games = m.games.slice(0, target.gameNo - 1); m.finishedAt = null;
    } else if (item.action === 'SET' && !isPlayableScore(item, m.format, item.gameNo)) deny(422, 'SCORE_INVALID');
    m.log.push(entry);
    if (item.action !== 'UNDO') {
      const score = liveGameState(m.log, item.gameNo, m.format);
      if (checkGame(score, m.format, item.gameNo) === null) {
        m.games.push({ number: item.gameNo, score1: score.score1, score2: score.score2 }); m.version++;
        if (decided(m.games, m.format).decided) m.finishedAt = new Date().toISOString();
      }
    }
  }
  return live(m);
}
export function umpireFixture() {
  const accounts = { a: { user: user('a', true), password: 'Temporary-A123!' }, b: { user: user('b'), password: 'Temporary-B123!' } };
  const sessions = new Map();
  const world = { matches: new Map([[IDS.game, match(IDS.game, 101, 'GAME')], [IDS.point, match(IDS.point, 102, 'POINT')],
    [IDS.other, match(IDS.other, 103, 'POINT')]]), calls: [], writes: [], errors: [], offline: new Set(), denied: new Set(), lostAck: new Set(),
    readCount(id) { return this.calls.filter((call) => call.path === `umpire/matches/${id}/live`).length; },
    pointWrites(id) { return this.writes.filter((call) => call.path === `umpire/matches/${id}/points`); },
    foreignPoint(id, side = 2) { const m = this.matches.get(id); points(m, { items: [{ clientKey: randomUUID(),
      expectedSeq: live(m).lastSeq, gameNo: live(m).current.gameNo, action: 'POINT', side }] }); },
    live(id) { return live(this.matches.get(id)); },
  };
  function issue(account) {
    const token = `${randomUUID().replaceAll('-', '')}.${'s'.repeat(43)}`;
    sessions.set(token, account); return { token, user: structuredClone(account.user) };
  }
  async function handle(route) {
    const req = route.request(); const url = new URL(req.url()); const path = url.pathname.split('/api/mobile/staff/v1/')[1];
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const body = req.postData() ? req.postDataJSON() : undefined;
    const token = req.headers().authorization?.replace(/^Bearer /, ''); const account = sessions.get(token);
    world.calls.push({ path, method, actor: account?.user.id });
    const respond = (json, status = 200) => route.fulfill({ json, status, headers: CORS });
    try {
      if (req.headers().cookie || req.headers()['x-ssr-secret']) throw new Error('Ambient credentials reached a fixture staff request');
      if (path === 'auth/sign-in' && method === 'POST') {
        const found = Object.values(accounts).find((value) => value.user.email === body?.email && value.password === body?.password);
        if (!found || token) deny(401, 'UNAUTHORIZED');
        return respond({ data: issue(found) });
      }
      if (!account) deny(401, 'UNAUTHORIZED');
      if (path === 'auth/me' && method === 'GET') return respond({ data: account.user });
      if (path === 'auth/sign-out' && method === 'POST') { sessions.delete(token); return respond({ data: { ok: true } }); }
      if (path === 'auth/change-password' && method === 'POST') {
        if (body?.currentPassword !== account.password || body.newPassword.length < 12) deny(422, 'VALIDATION_FAILED');
        account.password = body.newPassword; account.user.mustChangePassword = false; sessions.delete(token);
        return respond({ data: issue(account) });
      }
      if (account.user.mustChangePassword) deny(403, 'PASSWORD_CHANGE_REQUIRED');
      const allowed = account.user.id === IDS.a ? [IDS.game, IDS.point] : [IDS.other];
      if (path === 'umpire/matches' && method === 'GET') {
        const official = url.searchParams.get('status') === 'OFFICIAL'; const page = Number(url.searchParams.get('page') ?? 1);
        const data = allowed.map((id) => world.matches.get(id)).filter((m) => !world.denied.has(m.id)
          && (m.status === 'OFFICIAL') === official && (!url.searchParams.get('q') || String(m.matchNo).includes(url.searchParams.get('q').replace('#', ''))));
        return respond({ data: data.map(detail), total: data.length, page, pageSize: 20 });
      }
      const [, , id, action] = path.split('/'); const m = world.matches.get(id);
      if (!m) deny(404, 'MATCH_NOT_FOUND');
      if (!allowed.includes(id) || world.denied.has(id)) deny(403, 'MATCH_NOT_ASSIGNED');
      if (world.offline.has(id) && ['points', 'live'].includes(action)) return route.abort('internetdisconnected');
      if (!action && method === 'GET') return respond({ data: detail(m) });
      if (action === 'live' && method === 'GET') return respond({ data: live(m) });
      world.writes.push({ path, method, actor: account.user.id, body: structuredClone(body) });
      if (action === 'points' && method === 'POST') {
        const next = structuredClone(m); const data = points(next, body); world.matches.set(id, next);
        if (world.lostAck.delete(id)) return route.abort('failed');
        return respond({ data, warnings: [] });
      }
      if (action === 'finish') {
        m.finishedAt = method === 'DELETE' ? null : new Date().toISOString();
        return respond({ data: { id, finishedAt: m.finishedAt } });
      }
      if (body?.expectedVersion !== m.version) deny(409, 'MATCH_VERSION_CONFLICT');
      if (action === 'start' && method === 'POST') { m.status = 'LIVE'; m.version++; }
      else if (action === 'save-progress' && method === 'POST') {
        if (validateProgressGames(body.games, m.format).length) deny(422, 'SCORE_INVALID');
        m.games = body.games.map((game, index) => ({ number: index + 1, ...game })); m.version++;
      } else if (action === 'confirm' && method === 'POST') {
        const result = validateMatchScore({ ...body, format: m.format });
        if (!result.valid) deny(422, 'SCORE_INVALID');
        m.status = 'OFFICIAL'; m.canEnter = false; m.version++; m.resultType = body.resultType;
        m.games = body.games.map((game, index) => ({ number: index + 1, ...game }));
      } else throw new Error(`Unexpected simulated API operation ${method} ${path}`);
      return respond({ data: detail(m), warnings: [] });
    } catch (error) {
      if (!error.status) world.errors.push(String(error));
      return respond({ error: { code: error.code ?? 'FIXTURE_FAILURE', ...(error.state && { state: error.state }) } }, error.status ?? 500);
    }
  }
  world.attach = (context) => context.route('**/api/mobile/staff/v1/**', handle);
  return world;
}
