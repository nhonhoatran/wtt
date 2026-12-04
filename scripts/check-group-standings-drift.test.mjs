import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { diffStandings } from './check-group-standings-drift.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-group-standings-drift.mjs');

test('diffStandings reports rank and qualified changes only', () => {
  const stored = [
    { entryId: 'a', rank: 1, qualified: true },
    { entryId: 'b', rank: 2, qualified: true },
    { entryId: 'c', rank: 3, qualified: false },
  ];
  const fresh = [
    { entryId: 'a', rank: 1, qualified: true },
    { entryId: 'b', rank: 3, qualified: false },
    { entryId: 'c', rank: 2, qualified: true },
  ];
  assert.deepEqual(
    diffStandings(stored, fresh).map((c) => c.entryId),
    ['b', 'c'],
  );
  assert.deepEqual(diffStandings(stored, stored), []);
});

test('refuses to connect without the confirmed target and never prints the password', () => {
  const res = spawnSync(process.execPath, [script], {
    env: { ...process.env, DATABASE_URL: 'postgresql://kamito:s3cr%40t@db.internal:6543/kamito_tt_staging', MIGRATE_CONFIRM_TARGET: '' },
    encoding: 'utf8',
  });
  assert.equal(res.status, 3);
  assert.doesNotMatch(res.stdout + res.stderr, /s3cr/);
});
