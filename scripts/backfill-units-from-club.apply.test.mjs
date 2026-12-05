// Runs `--apply` for real against the _test database named by DATABASE_URL (skipped when there is none, or it is not a *_test one).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createPrismaClient } from '../packages/db/dist/index.js';
import { normalizeUnitKey } from '../packages/shared/dist/unit-contract.js';

const SCRIPT = fileURLToPath(new URL('./backfill-units-from-club.mjs', import.meta.url));
const url = process.env.DATABASE_URL;
const databaseName = url ? decodeURIComponent(new URL(url).pathname.slice(1)) : '';
const runnable = databaseName.endsWith('_test');
const FROM = '2026-01-01';

const tag = randomBytes(4).toString('hex');
const club = { a1: `CLB Xalpha ${tag}`, a2: `Xa ${tag}`, b: `Xbeta ${tag}` };
const code = { a: `BF${tag}A`.toUpperCase(), b: `BF${tag}B`.toUpperCase() };
const created = { players: [], dir: '' };
let db;

const player = (label, extra) => ({
  code: `BF${tag}${label}`.toUpperCase(),
  slug: `bf-${tag}-${label}`,
  fullName: `Backfill ${label} ${tag}`,
  normalizedName: `backfill ${label} ${tag}`,
  gender: 'MALE',
  countryCode: 'VIE',
  ...extra,
});

const run = (args, env = process.env) => spawnSync(process.execPath, [SCRIPT, ...args], { env, encoding: 'utf8' });

before(async () => {
  if (!runnable) return;
  db = createPrismaClient({ connectionString: url });
  created.dir = mkdtempSync(path.join(tmpdir(), 'backfill-apply-'));
  const unit = await db.unit.create({ data: { code: `BF${tag}X`.toUpperCase(), name: `Existing ${tag}`, kind: 'CLUB' }, select: { id: true } });
  created.existingUnit = unit.id;
  for (const row of [
    player('p1', { club: club.a1 }),
    player('p2', { club: club.a2 }),
    player('p3', { club: club.b }),
    player('p4', { club: club.a1 }),
    player('p5', {}),
  ]) created.players.push((await db.player.create({ data: row, select: { id: true, code: true } })));
  // p4 already has a stint (another unit): the backfill must leave it alone.
  await db.playerUnitHistory.create({ data: { playerId: created.players[3].id, unitId: created.existingUnit, fromDate: new Date('2025-01-01T00:00:00Z') } });
});

after(async () => {
  if (!db) return;
  const ids = created.players.map((p) => p.id);
  const units = await db.unit.findMany({ where: { code: { in: [code.a, code.b, `BF${tag}X`.toUpperCase(), `BF${tag}OFF`.toUpperCase()] } }, select: { id: true } });
  const unitIds = units.map((u) => u.id);
  await db.auditLog.deleteMany({ where: { entityId: { in: [...ids, ...unitIds] } } });
  await db.playerUnitHistory.deleteMany({ where: { playerId: { in: ids } } });
  await db.player.deleteMany({ where: { id: { in: ids } } });
  await db.unit.deleteMany({ where: { id: { in: unitIds } } });
  await db.$disconnect();
  if (created.dir) rmSync(created.dir, { recursive: true, force: true });
});

test('--apply creates units and stints from a reviewed CSV, writes audit rows, and a second run changes nothing', { skip: !runnable && 'needs a _test DATABASE_URL' }, async () => {
  const header = 'key,proposedCode,proposedName,kind,players,variants';
  // Two spellings reviewed into one unit (same code, name and kind), plus one more unit.
  const csv = [
    header,
    `${normalizeUnitKey(club.a1)},${code.a},Alpha ${tag},CLUB,2,x`,
    `${normalizeUnitKey(club.a2)},${code.a},Alpha ${tag},CLUB,1,x`,
    `${normalizeUnitKey(club.b)},${code.b},Beta ${tag},PROVINCE,1,x`,
    '',
  ].join('\n');
  const file = path.join(created.dir, 'reviewed.csv');
  writeFileSync(file, csv);

  const first = run(['--apply', file, '--from-date', FROM]);
  assert.equal(first.status, 0, first.stderr);
  const [p1, p2, p3, p4, p5] = created.players;
  const unitA = await db.unit.findUnique({ where: { code: code.a } });
  const unitB = await db.unit.findUnique({ where: { code: code.b } });
  assert.ok(unitA && unitB);
  assert.equal(unitB.kind, 'PROVINCE');
  assert.equal(await db.unit.count({ where: { code: code.a } }), 1);

  const stintOf = (playerId) => db.playerUnitHistory.findMany({ where: { playerId } });
  const [s1, s2, s3, s4, s5] = await Promise.all([p1, p2, p3, p4, p5].map((p) => stintOf(p.id)));
  assert.deepEqual([s1, s2].map((rows) => rows.map((r) => [r.unitId, r.toDate])), [[[unitA.id, null]], [[unitA.id, null]]]);
  assert.equal(s1[0].fromDate.toISOString().slice(0, 10), FROM);
  assert.deepEqual(s3.map((r) => r.unitId), [unitB.id]);
  assert.deepEqual(s4.map((r) => r.unitId), [created.existingUnit]);
  assert.equal(s5.length, 0);

  const unitAudits = await db.auditLog.findMany({ where: { entityId: { in: [unitA.id, unitB.id] }, action: 'unit.create' } });
  assert.equal(unitAudits.length, 2);
  const stintAudits = await db.auditLog.findMany({ where: { entityId: { in: [p1.id, p2.id, p3.id, p4.id, p5.id] }, action: 'player.unit.add' } });
  assert.deepEqual(stintAudits.map((row) => row.entityId).sort(), [p1.id, p2.id, p3.id].sort());
  assert.ok(stintAudits.every((row) => row.actorType === 'SYSTEM' && row.after.source === 'backfill'));

  const second = run(['--apply', file, '--from-date', FROM]);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /0 units created, 0 stints created/);
  assert.equal(await db.playerUnitHistory.count({ where: { playerId: { in: created.players.map((p) => p.id) } } }), 4);
});

test('--apply writes nothing when a reviewed unit is switched off', { skip: !runnable && 'needs a _test DATABASE_URL' }, async () => {
  const off = await db.unit.create({ data: { code: `BF${tag}OFF`.toUpperCase(), name: `Off ${tag}`, kind: 'CLUB', isActive: false }, select: { id: true } });
  const extra = await db.player.create({ data: player('p6', { club: `Xoff ${tag}` }), select: { id: true, code: true } });
  created.players.push(extra);
  const file = path.join(created.dir, 'off.csv');
  writeFileSync(file, `key,proposedCode,proposedName,kind,players,variants
${normalizeUnitKey(`Xoff ${tag}`)},${`BF${tag}OFF`.toUpperCase()},Off ${tag},CLUB,1,x
`);
  const result = run(['--apply', file, '--from-date', FROM]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /switched off/);
  assert.equal(await db.playerUnitHistory.count({ where: { playerId: extra.id } }), 0);
  await db.unit.delete({ where: { id: off.id } });
});

test('--apply refuses a database that is not _test without --production, before touching it', () => {
  const env = { ...process.env, DATABASE_URL: 'postgresql://u:p@localhost:5433/kamito_not_a_test_db' };
  const unconfirmed = run(['--apply', 'none.csv', '--from-date', FROM], env);
  assert.notEqual(unconfirmed.status, 0);
  assert.match(unconfirmed.stderr, /Refusing to run/);
  const confirmed = run(['--apply', 'none.csv', '--from-date', FROM, '--confirm-target', 'localhost:5433/kamito_not_a_test_db'], env);
  assert.notEqual(confirmed.status, 0);
  assert.match(confirmed.stderr, /--production/);
});
