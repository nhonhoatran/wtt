import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkMigrations, restoreNameProblem } from './db-dump-tools.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(dir, 'db-restore.mjs');
const url = 'postgresql://kamito:s3cr%40t@127.0.0.1:1/kamito_tt_a_test';
const CONFIRM = ['--confirm-target', '127.0.0.1:1/x_restore_drill_test'];

const tempDirs = [];
after(() => { for (const d of tempDirs) rmSync(d, { recursive: true, force: true }); });

function run(args, env = { DATABASE_URL: url }) {
  return spawnSync(process.execPath, [script, ...args], { cwd: dir, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8', input: '' });
}

function fixture(manifestOverride) {
  const d = mkdtempSync(path.join(os.tmpdir(), 'restore-test-'));
  tempDirs.push(d);
  const file = path.join(d, 'kamito_tt_a_test-20261130-000000.dump');
  const body = Buffer.from('PGDMP-fake-dump-body');
  writeFileSync(file, body);
  const manifest = manifestOverride ?? { database: 'kamito_tt_a_test', bytes: body.length, sha256: createHash('sha256').update(body).digest('hex'), counts: { User: 0 }, migrations: [] };
  writeFileSync(`${file}.json`, JSON.stringify(manifest));
  return file;
}

test('checkMigrations flags unfinished, rolled back, missing and extra', () => {
  const rows = [
    { name: 'm1', finished: true, rolledBack: false },
    { name: 'm2', finished: false, rolledBack: false },
    { name: 'm3', finished: true, rolledBack: true },
    { name: 'm9', finished: true, rolledBack: false },
  ];
  const problems = checkMigrations(rows, ['m1', 'm2', 'm3', 'm4']);
  assert.deepEqual(problems, ['migration m2 not finished', 'migration m3 rolled back', 'migration m4 missing', 'migration m9 unexpected']);
  assert.deepEqual(checkMigrations([{ name: 'm1', finished: true, rolledBack: false }], ['m1']), []);
});

test('restoreNameProblem enforces pattern, distinct names and drill suffix', () => {
  assert.equal(restoreNameProblem('restore_x_test', 'src_test', 'url_test', false), null);
  assert.match(restoreNameProblem('Upper', 's', 'u', false), /must match/);
  assert.match(restoreNameProblem('1abc', 's', 'u', false), /must match/);
  assert.match(restoreNameProblem('a"; drop', 's', 'u', false), /must match/);
  assert.match(restoreNameProblem('src_test', 'src_test', 'u', false), /differ from the source/);
  assert.match(restoreNameProblem('url_test', 's', 'url_test', false), /differ from the DATABASE_URL/);
  assert.match(restoreNameProblem('plain_test', 's', 'u', true), /_restore_drill_test/);
  assert.equal(restoreNameProblem('x_restore_drill_test', 's', 'u', true), null);
});

test('restore without a manifest fails before any DB call', () => {
  const r = run(['--file', path.join(os.tmpdir(), 'missing.dump'), '--into', 'x_restore_drill_test']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /manifest missing/);
});

test('an empty {} manifest is rejected before any DB call', () => {
  const r = run(['--file', fixture({}), '--into', 'x_restore_drill_test', '--drill', ...CONFIRM]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /manifest invalid fields/);
});

test('a flipped byte is rejected on sha256, a truncated file on size', () => {
  const file = fixture();
  const buf = readFileSync(file);
  buf[3] ^= 0xff;
  writeFileSync(file, buf);
  const r = run(['--file', file, '--into', 'x_restore_drill_test', ...CONFIRM]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /sha256/);
  writeFileSync(file, buf.subarray(0, 5));
  const r2 = run(['--file', file, '--into', 'x_restore_drill_test', ...CONFIRM]);
  assert.equal(r2.status, 2);
  assert.match(r2.stderr, /size/);
});

test('--drill with a non-drill name is refused (exit 2) without touching a DB', () => {
  const r = run(['--file', fixture(), '--into', 'plain_copy_test', '--drill']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /_restore_drill_test/);
  assert.ok(!(r.stdout + r.stderr).includes('s3cr'));
});

test('restore with wrong typed confirmation exits 3 and hides the password', () => {
  const r = run(['--file', fixture(), '--into', 'x_restore_drill_test', '--drill', '--confirm-target', '127.0.0.1:1/kamito_tt_a_test']);
  assert.equal(r.status, 3);
  assert.ok(!(r.stdout + r.stderr).includes('s3cr'));
});

test('restore into the source database name is refused', () => {
  const r = run(['--file', fixture(), '--into', 'kamito_tt_a_test']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /differ from the source/);
});

test('restore without a TTY and no --confirm-target exits 3', () => {
  const r = run(['--file', fixture(), '--into', 'x_restore_drill_test']);
  assert.equal(r.status, 3);
});
