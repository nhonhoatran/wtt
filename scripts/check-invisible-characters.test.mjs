import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { findHits, formatHit, isSkipped, run } from './check-invisible-characters.mjs';

const cp = (n) => String.fromCodePoint(n);
const classes = [0x200b, 0x200f, 0x202a, 0x202e, 0x2060, 0x2064, 0x2066, 0x2069, 0xfeff, 0x00ad, 0x2028, 0x2029, 0x061c, 0xe0001, 0xe007f, 0xe0100, 0xe01ef];

test('detects every code point class with path:line:col', () => {
  for (const code of classes) {
    const hits = findHits('a.ts', `ok\nab${cp(code)}c`);
    assert.equal(hits.length, 1);
    assert.equal(formatHit(hits[0]), `a.ts:2:3 U+${code.toString(16).toUpperCase().padStart(4, '0')}`);
  }
});

test('visible spacing U+00A0 and plain text are clean', () => {
  assert.deepEqual(findHits('a.ts', `10${cp(0xa0)}km Việt Nam`), []);
});

test('allowlist suppresses exactly its path and code point', () => {
  const allow = [{ path: 'a.ts', codePoint: 0x200b, reason: 'fixture' }];
  assert.deepEqual(findHits('a.ts', `x${cp(0x200b)}`, allow), []);
  assert.equal(findHits('a.ts', `x${cp(0x200c)}`, allow).length, 1);
  assert.equal(findHits('b.ts', `x${cp(0x200b)}`, allow).length, 1);
});

test('binary extensions and plans/ are skipped', () => {
  assert.ok(isSkipped('x/logo.PNG') && isSkipped('plans/a/b.md') && isSkipped('f.woff2'));
  assert.ok(!isSkipped('docs/a.md') && !isSkipped('apps/plans/a.ts'));
});

test('run returns 1 on a planted hit, 0 on clean input, 2 on failure', () => {
  const log = () => {};
  assert.equal(run({ list: () => ['a.ts', 'plans/n.md'], read: () => `x${cp(0xfeff)}`, allowlist: [], log }), 1);
  assert.equal(run({ list: () => ['a.ts'], read: () => 'clean', allowlist: [], log }), 0);
  assert.equal(run({ list: () => { throw new Error('boom'); }, log }), 2);
});

test('a tracked file deleted in the working tree is skipped, other read errors fail the run', () => {
  const log = () => {};
  const gone = () => { throw Object.assign(new Error('gone'), { code: 'ENOENT' }); };
  assert.equal(run({ list: () => ['a.ts'], read: gone, allowlist: [], log }), 0);
  const denied = () => { throw Object.assign(new Error('denied'), { code: 'EACCES' }); };
  assert.equal(run({ list: () => ['a.ts'], read: denied, allowlist: [], log }), 2);
});

test('the real CLI exits 1 on a planted file and 0 when it is clean', () => {
  const script = fileURLToPath(new URL('./check-invisible-characters.mjs', import.meta.url));
  const dir = mkdtempSync(path.join(tmpdir(), 'invisible-guard-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    writeFileSync(path.join(dir, 'planted.ts'), ['// note', cp(0x2028), 'run()', ''].join(''));
    execFileSync('git', ['add', 'planted.ts'], { cwd: dir });
    const red = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    assert.equal(red.status, 1);
    assert.ok(red.stderr.includes('planted.ts:1:8 U+2028'));
    writeFileSync(path.join(dir, 'planted.ts'), ['// note', 'run()', ''].join(String.fromCharCode(10)));
    assert.equal(spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' }).status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
