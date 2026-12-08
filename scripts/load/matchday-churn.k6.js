// Match-day churn: 200 spectators on the public site while an operator saves progress and confirms results.
// Run through scripts/load/run-matchday-load.mjs, which seeds the world and starts the services.
import http from 'k6/http';
import { sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const world = JSON.parse(open(__ENV.WORLD_FILE));
const SITE = __ENV.SITE_URL;
const API = __ENV.API_URL;
const SSR_SECRET = __ENV.SSR_SECRET;
const VUS = Number(__ENV.READER_VUS || 200);
const RAMP = __ENV.RAMP || '1m';
const HOLD = __ENV.HOLD || '4m';
const DURATION = __ENV.CHURN_DURATION || '5m';
// Account pages are not covered: the harness has no public-session login (recorded boundary, phase 40e).
const BASELINE_PAGES = ['overview', 'matches_live', 'info_session', 'bracket', 'match_detail'];
const ALL_PAGES = [...BASELINE_PAGES, 'board', 'player_profile'];
// READER_PAGES: unset = the p16 baseline mix (comparable with p16 reports); `all` adds board and player_profile; or a comma list.
const requested = __ENV.READER_PAGES;
const PAGES = !requested ? BASELINE_PAGES : requested === 'all' ? ALL_PAGES : requested.split(',').filter((p) => ALL_PAGES.includes(p));
if (!PAGES.length) throw new Error(`READER_PAGES has no known page: ${requested}`);
const ENDPOINTS = [...ALL_PAGES.map((p) => `site_${p}`), 'api_schedule', 'api_matches', 'api_bracket', 'churn_save', 'churn_confirm'];
const trends = Object.fromEntries(ENDPOINTS.map((name) => [name, new Trend(`ep_${name}`, true)]));
const status429 = new Counter('status_429');
const status5xx = new Counter('status_5xx');
const dbBusy = new Counter('db_busy_retry');
const apiDirect = new Counter('api_direct_requests');
const churnConflicts = new Counter('churn_conflicts');
const churnSaves = new Counter('churn_saves');
const churnConfirms = new Counter('churn_confirms');

export const options = {
  scenarios: {
    readers: { executor: 'ramping-vus', startVUs: 0, stages: [{ duration: RAMP, target: VUS }, { duration: HOLD, target: VUS }], gracefulRampDown: '10s', exec: 'reader' },
    churn: { executor: 'constant-vus', vus: 1, duration: DURATION, exec: 'churn' },
    api: { executor: 'constant-vus', vus: 5, duration: DURATION, exec: 'apiReader' },
  },
  // Thresholds are informational for the report; the runner decides pass or fail from the summary JSON.
  summaryTrendStats: ['count', 'avg', 'med', 'p(95)', 'p(99)', 'max'],
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const base = `${SITE}/vi/events/${world.slug}`;

function record(name, res) {
  trends[name].add(res.timings.duration);
  if (res.status === 429) status429.add(1);
  if (res.status >= 500) status5xx.add(1);
  if (typeof res.body === 'string' && res.status >= 500 && res.body.includes('DB_BUSY_RETRY')) dbBusy.add(1);
}

export function reader() {
  const page = pick(PAGES);
  const url = {
    overview: base,
    matches_live: `${base}/matches?state=live`,
    info_session: `${base}/info?session=${world.sessionCode}`,
    bracket: `${base}/draws/${pick(world.subEventCodes)}`,
    match_detail: `${base}/matches/${pick(world.matchNos)}`,
    board: `${base}/board`,
    player_profile: `${SITE}/vi/players/${pick(world.playerSlugs)}`,
  }[page];
  record(`site_${page}`, http.get(url, { tags: { name: `site_${page}` } }));
  sleep(1 + Math.random() * 2);
}

export function apiReader() {
  const headers = { 'x-internal-secret': SSR_SECRET };
  const root = `${API}/api/v1/public/events/${world.slug}`;
  const calls = [
    ['api_schedule', `${root}/schedule`],
    ['api_matches', `${root}/matches?state=live`],
    ['api_bracket', `${root}/draws/${pick(world.subEventCodes)}?kind=main`],
  ];
  for (const [name, url] of calls) {
    record(name, http.get(url, { headers, tags: { name } }));
    apiDirect.add(1);
  }
  sleep(1);
}

const versions = new Map([...world.live, ...world.ready].map((m) => [m.id, m.version]));
const write = (path, body, name) => {
  const params = { headers: { 'Content-Type': 'application/json', Cookie: world.cookie, Origin: world.origin }, tags: { name } };
  const res = http.post(`${API}/api/v1/admin${path}`, JSON.stringify(body), params);
  record(name, res);
  if (res.status === 409) churnConflicts.add(1);
  return res;
};
const keepVersion = (id, res) => {
  if (res.status === 200) versions.set(id, res.json('data.version'));
  else if (res.status === 409) {
    const fresh = http.get(`${API}/api/v1/admin/matches/${id}`, { headers: { Cookie: world.cookie } });
    if (fresh.status === 200) versions.set(id, fresh.json('data.version'));
  }
};

// Every iteration is five seconds: one save on a LIVE match and one confirm of a scheduled match.
export function churn() {
  const started = Date.now();
  const n = __ITER;
  const live = world.live[n % world.live.length];
  const score = { score1: 1 + (n % 9), score2: 2 };
  const saved = write(`/matches/${live.id}/save-progress`, { expectedVersion: versions.get(live.id), games: [score] }, 'churn_save');
  keepVersion(live.id, saved);
  if (saved.status === 200) churnSaves.add(1);
  const next = world.ready[n];
  if (next) {
    const { bestOf, pointsPerGame } = world.format;
    const games = Array.from({ length: Math.ceil(bestOf / 2) }, () => ({ score1: pointsPerGame, score2: 0 }));
    const confirmed = write(`/matches/${next.id}/confirm`, { expectedVersion: versions.get(next.id), resultType: 'NORMAL', games }, 'churn_confirm');
    keepVersion(next.id, confirmed);
    if (confirmed.status === 200) churnConfirms.add(1);
  }
  sleep(Math.max(0, 5 - (Date.now() - started) / 1000));
}

const stat = (data, name) => {
  const m = data.metrics[name];
  return m ? { count: m.values.count, avg: m.values.avg, p50: m.values.med, p95: m.values['p(95)'], p99: m.values['p(99)'], max: m.values.max } : null;
};
const total = (data, name) => (data.metrics[name] ? data.metrics[name].values.count : 0);

export function handleSummary(data) {
  const summary = {
    endpoints: Object.fromEntries(ENDPOINTS.map((name) => [name, stat(data, `ep_${name}`)])),
    counters: Object.fromEntries(['status_429', 'status_5xx', 'db_busy_retry', 'api_direct_requests', 'churn_conflicts', 'churn_saves', 'churn_confirms', 'http_reqs'].map((name) => [name, total(data, name)])),
    iterations: total(data, 'iterations'),
    durationMs: data.state.testRunDurationMs,
  };
  return { [__ENV.SUMMARY_FILE]: JSON.stringify(summary, null, 2) };
}
