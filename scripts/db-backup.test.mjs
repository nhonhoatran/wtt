import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { compareCounts, connArgs, dumpFileName, expiredDumps, parseArgs, parseCounts, parseMigrations, partialDumps, pgRunner } from './db-dump-tools.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const url = 'postgresql://kamito:s3cr%40t@db.internal:6543/kamito_tt_staging';

test('parseArgs handles flags, inline values and rejects unknown/missing', () => {
  const spec = { keep: 'string', drill: 'boolean' };
  assert.deepEqual(parseArgs(['--keep', '3', '--drill'], spec).values, { keep: '3', drill: true });
  assert.deepEqual(parseArgs(['--keep=5'], spec).values, { keep: '5' });
  assert.throws(() => parseArgs(['--nope'], spec), /unknown flag --nope/);
  assert.throws(() => parseArgs(['--keep'], spec), /needs a value/);
  assert.throws(() => parseArgs(['--keep', '--drill'], spec), /needs a value/);
  assert.throws(() => parseArgs(['stray'], spec), /unexpected argument/);
});

test('dumpFileName uses a UTC stamp with milliseconds and rejects unsafe names', () => {
  assert.equal(dumpFileName('kamito_tt_test', new Date('2026-11-30T09:05:07.042Z')), 'kamito_tt_test-20261130-090507042.dump');
  for (const bad of ['../x', 'a/b', 'a\\b', '', 'a b']) assert.throws(() => dumpFileName(bad, new Date()), /not safe/);
});

test('expiredDumps keeps newest N and never matches foreign files', () => {
  const files = [
    'a_test-20261101-000000.dump', 'a_test-20261102-000000.dump', 'a_test-20261103-000000.dump',
    'a_test-20261104-000000.dump.partial', 'a_test-20261104-000000.dump.json', 'a_test_x-20261101-000000.dump',
    'a_test-20261105-000000123.dump', 'other_db-20260101-000000.dump', 'notes.txt',
  ];
  assert.deepEqual(expiredDumps(files, 'a_test', 2), ['a_test-20261102-000000.dump', 'a_test-20261101-000000.dump']);
  assert.deepEqual(expiredDumps(files, 'a_test', 7), []);
  assert.equal(expiredDumps(files, 'a_test', 1).length, 3);
  assert.deepEqual(partialDumps(files, 'a_test'), ['a_test-20261104-000000.dump.partial']);
});

test('pgRunner: wsl docker on win32 without docker, password only in env, WSLENV appended', () => {
  const r = pgRunner({ via: 'docker', container: 'pg1', platform: 'win32', hasDocker: false });
  const { command, args } = r.build('pg_dump', ['-Fc']);
  assert.equal(command, 'wsl.exe');
  assert.deepEqual(args, ['-e', 'docker', 'exec', '-i', '-e', 'PGPASSWORD', 'pg1', 'pg_dump', '-w', '-Fc']);
  assert.ok(!args.join(' ').includes('pw'));
  const prev = process.env.WSLENV;
  process.env.WSLENV = 'FOO/p';
  try {
    assert.deepEqual(r.env('pw'), { PGPASSWORD: 'pw', WSLENV: 'FOO/p:PGPASSWORD/u' });
  } finally {
    if (prev === undefined) delete process.env.WSLENV; else process.env.WSLENV = prev;
  }
});

test('pgRunner: native docker, local (-w, sslmode) and invalid container', () => {
  assert.equal(pgRunner({ via: 'docker', container: 'c', platform: 'linux', hasDocker: true }).build('psql', []).command, 'docker');
  const local = pgRunner({ via: 'local', sslmode: 'require' });
  assert.deepEqual(local.build('psql', ['-X']), { command: 'psql', args: ['-w', '-X'] });
  assert.deepEqual(local.env('p'), { PGPASSWORD: 'p', PGSSLMODE: 'require' });
  assert.throws(() => pgRunner({ via: 'docker' }), /container/);
  assert.throws(() => pgRunner({ via: 'docker', container: '--privileged' }), /container/);
});

test('connArgs: container uses loopback 5432, local uses the URL host/port', () => {
  const t = { host: 'db.internal', port: '6543', user: 'u' };
  assert.deepEqual(connArgs(t, pgRunner({ via: 'docker', container: 'c' })), ['-h', '127.0.0.1', '-p', '5432', '-U', 'u']);
  assert.deepEqual(connArgs(t, pgRunner({ via: 'local' })), ['-h', 'db.internal', '-p', '6543', '-U', 'u']);
});

test('psql output parsers accept CRLF', () => {
  assert.deepEqual(parseCounts('User|2\r\nPlayer|1\r\n'), { User: 2, Player: 1 });
  assert.deepEqual(parseMigrations('m1|t|f\r\nm2|t|t\r\n'), [
    { name: 'm1', finished: true, rolledBack: false },
    { name: 'm2', finished: true, rolledBack: true },
  ]);
});

test('compareCounts reports only mismatches', () => {
  assert.deepEqual(compareCounts({ A: 1, B: 2 }, { A: 1, B: 3 }), [{ table: 'B', expected: 2, actual: 3 }]);
  assert.deepEqual(compareCounts({ A: 1 }, { A: 1 }), []);
});

test('backup refuses a mismatching target (exit 3) and never prints the password', () => {
  const r = spawnSync(process.execPath, [path.join(dir, 'db-backup.mjs'), '--confirm-target', 'db.internal:5432/kamito_tt_staging'], {
    cwd: dir, env: { PATH: process.env.PATH, DATABASE_URL: url }, encoding: 'utf8',
  });
  assert.equal(r.status, 3);
  assert.ok(!(r.stdout + r.stderr).includes('s3cr'));
  assert.match(r.stdout, /db\.internal:6543\/kamito_tt_staging/);
});

test('backup without any confirmation exits 3; bad --keep exits 2', () => {
  const env = { PATH: process.env.PATH, DATABASE_URL: url };
  assert.equal(spawnSync(process.execPath, [path.join(dir, 'db-backup.mjs')], { cwd: dir, env }).status, 3);
  const r = spawnSync(process.execPath, [path.join(dir, 'db-backup.mjs'), '--confirm-target', 'db.internal:6543/kamito_tt_staging', '--keep', '0'], { cwd: dir, env });
  assert.equal(r.status, 2);
});
