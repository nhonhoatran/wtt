import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRunEnv, confirmLoadTarget, countUpstream, LOAD_PORTS, summaryMarkdown } from './run-matchday-load.mjs';

const good = {
  DATABASE_URL: 'postgresql://u:p@localhost:5433/kamito_tt_x_test', REDIS_URL: 'redis://localhost:6380/1',
  MIGRATE_CONFIRM_TARGET: 'localhost:5433/kamito_tt_x_test', APP_ENV: 'test', QUEUE_PREFIX: 'kamito-tt:test',
};

test('accepts a confirmed local _test database', () => {
  assert.equal(confirmLoadTarget(good), 'localhost:5433/kamito_tt_x_test');
});

test('refuses a database whose name does not end in _test', () => {
  const env = { ...good, DATABASE_URL: 'postgresql://u:p@localhost:5433/kamito_tt', MIGRATE_CONFIRM_TARGET: 'localhost:5433/kamito_tt' };
  assert.throws(() => confirmLoadTarget(env), /Refusing/);
});

test('refuses a remote database, a remote Redis, a missing confirmation and a foreign queue namespace', () => {
  assert.throws(() => confirmLoadTarget({ ...good, DATABASE_URL: 'postgresql://u:p@db.example.com:5433/kamito_tt_x_test' }), /Refusing/);
  assert.throws(() => confirmLoadTarget({ ...good, REDIS_URL: 'redis://cache.example.com:6379/1' }), /Refusing/);
  assert.throws(() => confirmLoadTarget({ ...good, MIGRATE_CONFIRM_TARGET: undefined }), /Refusing/);
  assert.throws(() => confirmLoadTarget({ ...good, QUEUE_PREFIX: 'kamito-tt' }), /Refusing/);
  assert.throws(() => confirmLoadTarget({}), /must be set/);
});

test('run env uses the run ports and never points the client at another host', () => {
  const env = buildRunEnv(good, '/tmp/run');
  assert.equal(env.API_INTERNAL_URL, `http://localhost:${LOAD_PORTS.api}`);
  assert.equal(env.REVALIDATE_ALLOWED_HOSTS, `localhost:${LOAD_PORTS.client}`);
  assert.equal(env.DATABASE_URL, good.DATABASE_URL);
  assert.deepEqual(Object.values(LOAD_PORTS), [3431, 3432, 3433]);
});

test('upstream count ignores admin and health lines and the direct k6 API reads', () => {
  const log = ['{"route":"/api/v1/public/events/a"}', '{"route":"/api/v1/public/events/a/schedule"}', '{"route":"/api/v1/admin/matches/1"}', '', '{"route":"/api/v1/public/x"}'].join('\n');
  assert.equal(countUpstream(log, 1), 2);
  assert.equal(countUpstream(log, 99), 0);
});

test('markdown report lists percentiles per endpoint and the error counters', () => {
  const summary = {
    durationMs: 300000,
    endpoints: { site_overview: { count: 10, p50: 12.4, p95: 80, p99: 120, max: 200 }, api_schedule: null },
    counters: { status_429: 0, status_5xx: 1, db_busy_retry: 0, api_direct_requests: 0, churn_conflicts: 2, churn_saves: 5, churn_confirms: 4 },
  };
  const md = summaryMarkdown(summary, { label: 'baseline', runId: 'r', target: 't', vus: 200, commit: 'abc', upstream: 5, machine: 'm' });
  assert.match(md, /\| site_overview \| 10 \| 12 \| 80 \| 120 \| 200 \|/);
  assert.match(md, /5xx: 1/);
  assert.match(md, /per page render: 0\.500/);
  assert.doesNotMatch(md, /api_schedule/);
});

test('k6 script reads board and player profile pages from the world file', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('./matchday-churn.k6.js', import.meta.url), 'utf8');
  assert.ok(source.includes("ALL_PAGES = [...BASELINE_PAGES, 'board', 'player_profile']"));
  assert.ok(source.includes("BASELINE_PAGES = ['overview', 'matches_live', 'info_session', 'bracket', 'match_detail']"));
  assert.ok(source.includes('__ENV.READER_PAGES'));
  assert.match(source, /\/vi\/players\/\$\{pick\(world\.playerSlugs\)\}/);
  assert.match(source, /board: `\$\{base\}\/board`/);
});
