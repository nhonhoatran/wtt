import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMobileBrowserRun } from './mobile-browser-contract.mjs';

const valid = { DATABASE_URL: 'postgresql://u:p@localhost:5432/mobile_ci_test',
  MIGRATE_CONFIRM_TARGET: 'localhost:5432/mobile_ci_test', REDIS_URL: 'redis://localhost:6379',
  APP_ENV: 'test', QUEUE_PREFIX: 'kamito-tt:test' };

test('refuses live/remote/unconfirmed targets and overlapping server ports before starting processes', () => {
  for (const change of [
    { DATABASE_URL: 'postgresql://u:p@localhost:5432/mobile_live' },
    { DATABASE_URL: 'postgresql://u:p@db.example.test:5432/mobile_ci_test' },
    { MIGRATE_CONFIRM_TARGET: 'localhost:5432/another_test' }, { APP_ENV: 'production' },
    { QUEUE_PREFIX: 'kamito-tt:development' }, { REDIS_URL: 'redis://remote.example.test:6379' },
    { MOBILE_SITE_URL: 'http://localhost:8082' }, { MOBILE_PREVIEW_URL: 'http://remote.example.test:8082' },
    { MOBILE_API_PORT: '3101' }, { MOBILE_API_PORT: 'NaN' }, { MOBILE_SITE_URL: 'http://localhost:3101/path' },
  ]) assert.throws(() => createMobileBrowserRun('/repo', { ...valid, ...change }));
});

test('preview receives a matching dev origin and OS paths without server/provider secrets', () => {
  const run = createMobileBrowserRun('/repo', { ...valid, Path: 'tools', AUTH_SECRET: 'server-only',
    SSR_INTERNAL_SECRET: 'internal-only', GITHUB_TOKEN: 'provider-only', EXPO_PUBLIC_SITE_URL: 'https://production.example.test' });
  assert.equal(run.previewEnv.Path, 'tools');
  assert.equal(run.previewEnv.NODE_ENV, 'development');
  assert.equal(run.previewEnv.EXPO_PUBLIC_SITE_URL, run.site);
  assert.equal(run.previewEnv.EXPO_NO_DOTENV, '1');
  for (const key of ['DATABASE_URL', 'REDIS_URL', 'AUTH_SECRET', 'SSR_INTERNAL_SECRET', 'GITHUB_TOKEN'])
    assert.equal(key in run.previewEnv, false, key);
  assert.equal(run.env.MOBILE_BROWSER_RUN, '1');
  assert.equal(run.env.NODE_ENV, 'test');
  assert.equal(run.env.API_FETCH_TIMEOUT_MS, '5000');
  assert.equal(run.env.PUBLIC_REVALIDATE_SECONDS, '60');
  assert.equal(run.env.MATCHDAY_REVALIDATE_SECONDS, '30');
  assert.equal(new Set(run.ports).size, 3);
  const custom = createMobileBrowserRun('/repo', { ...valid, API_FETCH_TIMEOUT_MS: '8000',
    PUBLIC_REVALIDATE_SECONDS: '120', MATCHDAY_REVALIDATE_SECONDS: '15' });
  assert.equal(custom.env.API_FETCH_TIMEOUT_MS, '8000');
  assert.equal(custom.env.PUBLIC_REVALIDATE_SECONDS, '120');
  assert.equal(custom.env.MATCHDAY_REVALIDATE_SECONDS, '15');
});
