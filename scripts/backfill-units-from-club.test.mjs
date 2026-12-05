import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { assertApplyAllowed, assertFromDateAllowed, checkTarget, codeFromKey, groupClubs, guessKind, isRealDate, isRunAsScript, parseCsv, toCsv, validateRows } from './backfill-units-from-club.mjs';

test('groups club spellings by normalized key, most used spelling first', () => {
  const groups = groupClubs([
    { club: 'CLB Hà Nội', players: 3 },
    { club: 'Hà Nội', players: 5 },
    { club: ' ha noi ', players: 1 },
    { club: 'Quân Đội', players: 4 },
    { club: '   ', players: 9 },
    { club: null, players: 2 },
  ]);
  assert.deepEqual(groups.map((g) => [g.key, g.players]), [['ha noi', 9], ['quan doi', 4]]);
  assert.equal(groups[0].proposedName, 'Hà Nội');
  assert.deepEqual(groups[0].variants, ['Hà Nội', 'CLB Hà Nội', 'ha noi']);
  assert.equal(groups[0].proposedCode, 'HA-NOI');
  assert.equal(groups[1].proposedCode, 'QUAN-DOI');
});

test('proposed codes stay unique and within 40 characters', () => {
  const long = 'x'.repeat(60);
  const groups = groupClubs([{ club: `${long}a`, players: 1 }, { club: `${long}b`, players: 1 }]);
  assert.equal(new Set(groups.map((g) => g.proposedCode)).size, 2);
  assert.ok(groups.every((g) => g.proposedCode.length <= 40));
  assert.equal(codeFromKey('ho chi minh'), 'HO-CHI-MINH');
});

test('guesses the kind from the wording', () => {
  assert.equal(guessKind(['CLB Sao Mai']), 'CLUB');
  assert.equal(guessKind(['Đoàn Hà Nội']), 'PROVINCE');
  assert.equal(guessKind(['Quân Đội']), 'CLUB');
});

test('csv round trip keeps commas, quotes and accents', () => {
  const groups = groupClubs([{ club: 'CLB "Sao, Mai"', players: 2 }, { club: 'Sao, Mai', players: 1 }]);
  const csv = toCsv(groups);
  assert.match(csv.split('\n')[0], /^key,proposedCode,proposedName,kind,players,variants$/);
  const [row] = parseCsv(csv);
  assert.equal(row.key, 'sao mai');
  assert.equal(row.name, 'CLB "Sao, Mai"');
  assert.equal(row.players, 3);
  assert.deepEqual(parseCsv(csv.replaceAll('\n', '\r\n')), parseCsv(csv));
});

test('rejects a CSV with another header or rows the reviewer broke', () => {
  assert.throws(() => parseCsv('a,b\n1,2\n'), /header/);
  const ok = { key: 'a', code: 'A', name: 'A', kind: 'CLUB' };
  validateRows([ok]);
  assert.throws(() => validateRows([{ ...ok, code: 'a b' }]), /bad code/);
  assert.throws(() => validateRows([{ ...ok, kind: 'TEAM' }]), /kind/);
  // Two spellings may share one unit when name and kind agree; a different name or kind is refused.
  validateRows([ok, { ...ok, key: 'b' }]);
  assert.throws(() => validateRows([ok, { ...ok, key: 'b', name: 'B' }]), /different name or kind/);
  assert.throws(() => validateRows([ok, { ...ok, key: 'b', kind: 'SECTOR' }]), /different name or kind/);
});

test('runs on a local _test database only, otherwise the exact target must be confirmed', () => {
  assert.equal(checkTarget('postgresql://u:p@localhost:5433/kamito_x_test', undefined), 'localhost:5433/kamito_x_test');
  assert.throws(() => checkTarget('postgresql://u:p@localhost:5433/kamito_dev', undefined), /Refusing/);
  assert.throws(() => checkTarget('postgresql://u:p@db.example.com:5432/app_test', undefined), /Refusing/);
  assert.equal(checkTarget('postgresql://u:p@db.example.com:5432/app', 'db.example.com:5432/app'), 'db.example.com:5432/app');
});

test('accepts only real calendar dates', () => {
  assert.equal(isRealDate('2026-12-05'), true);
  assert.equal(isRealDate('2026-02-30'), false);
  assert.equal(isRealDate('2026-13-01'), false);
  assert.equal(isRealDate('26-1-1'), false);
  assert.equal(isRealDate(undefined), false);
});

test('recognises itself through a different path to the same file, and not another file', () => {
  const here = fileURLToPath(import.meta.url);
  assert.equal(isRunAsScript(here, here), true);
  assert.equal(isRunAsScript('', here), false);
  assert.equal(isRunAsScript(`${here}.missing`, here), false);
});

test('apply needs --production unless the database name ends in _test', () => {
  assertApplyAllowed('localhost:5433/kamito_x_test', false);
  assertApplyAllowed('db.example.com:5432/app', true);
  assert.throws(() => assertApplyAllowed('db.example.com:5432/app', false), /--production/);
  assert.throws(() => assertApplyAllowed('localhost:5433/kamito_dev', false), /--production/);
});

test('--from-date cannot be later than today in Vietnam time', () => {
  const now = new Date('2026-12-05T20:00:00Z'); // already 2026-12-06 in Vietnam
  assertFromDateAllowed('2026-12-06', now);
  assertFromDateAllowed('2026-01-01', now);
  assert.throws(() => assertFromDateAllowed('2026-12-07', now), /after today/);
  assert.throws(() => assertFromDateAllowed('2026-02-30', now), /real date/);
  assert.throws(() => assertFromDateAllowed(undefined, now), /real date/);
});
