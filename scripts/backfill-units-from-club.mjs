#!/usr/bin/env node
// Proposes units from the distinct free-text Player.club values and, after review, creates them.
//   --dry-run [--out file.csv]            (default) prints/writes the proposal, writes nothing to the database
//   --apply file.csv --from-date YYYY-MM-DD [--production]  creates missing units by code (never renames) and one open stint for
//                                            players that have no stint yet; one transaction, idempotent
// A target other than a local *_test database needs --confirm-target host:port/database.
// --apply on a database whose name does not end in _test also needs --production.
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalizeUnitKey } from '../packages/shared/dist/unit-contract.js';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const CSV_HEADER = ['key', 'proposedCode', 'proposedName', 'kind', 'players', 'variants'];
const VARIANT_SEPARATOR = ' | ';
const MAX_CODE = 40;
const TX_OPTIONS = { timeout: 600_000, maxWait: 10_000 };
const CHUNK = 1000;

/** Where the script may run: a local *_test database, or any target the caller names exactly. */
export function checkTarget(databaseUrl, confirmTarget) {
  const url = new URL(databaseUrl);
  const database = decodeURIComponent(url.pathname.slice(1));
  const target = `${url.hostname}:${url.port || '5432'}/${database}`;
  const localTest = LOCAL_HOSTS.includes(url.hostname) && database.endsWith('_test');
  if (!localTest && confirmTarget !== target) throw new Error(`Refusing to run against ${target}: pass --confirm-target ${target} to confirm`);
  return target;
}

/** Writes only reach a *_test database unless the caller says `--production`. */
export function assertApplyAllowed(target, production) {
  const database = target.slice(target.lastIndexOf('/') + 1);
  if (!database.endsWith('_test') && !production) throw new Error(`Refusing --apply on ${target}: its name does not end in _test; add --production to write to it`);
}

const stripNoise = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

/** "ha noi" -> "HA-NOI"; capped at 40 characters. */
export function codeFromKey(key) {
  return stripNoise(key).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, MAX_CODE).replace(/-+$/g, '');
}

const PROVINCE_WORDS = /^(doan|tp|thanh pho|tinh)\b/;
const CLUB_WORDS = /^(clb|cau lac bo|club)\b/;

/** CLB when a variant says so, province when it starts with a province word, otherwise a club; the reviewer changes it in the CSV. */
export function guessKind(variants) {
  const plain = variants.map((variant) => stripNoise(variant).toLowerCase().trim());
  if (plain.some((variant) => CLUB_WORDS.test(variant))) return 'CLUB';
  if (plain.some((variant) => PROVINCE_WORDS.test(variant))) return 'PROVINCE';
  return 'CLUB';
}

/** `rows`: { club, players } as counted per exact club text. Groups them by normalized key, most used spelling first. */
export function groupClubs(rows) {
  const groups = new Map();
  for (const { club, players } of rows) {
    const text = (club ?? '').trim();
    const key = normalizeUnitKey(text);
    if (!key) continue;
    const group = groups.get(key) ?? { key, variants: new Map(), players: 0 };
    group.variants.set(text, (group.variants.get(text) ?? 0) + Number(players));
    group.players += Number(players);
    groups.set(key, group);
  }
  const used = new Set();
  return [...groups.values()]
    .sort((a, b) => b.players - a.players || a.key.localeCompare(b.key))
    .map((group) => {
      const variants = [...group.variants].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([text]) => text);
      const base = codeFromKey(group.key) || 'DON-VI';
      let code = base;
      for (let n = 2; used.has(code); n += 1) code = `${base.slice(0, MAX_CODE - 4)}-${n}`;
      used.add(code);
      return { key: group.key, proposedCode: code, proposedName: variants[0], kind: guessKind(variants), players: group.players, variants };
    });
}

const csvCell = (value) => (/[",\r\n]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : String(value));

export function toCsv(groups) {
  const lines = groups.map((g) => [g.key, g.proposedCode, g.proposedName, g.kind, g.players, g.variants.join(VARIANT_SEPARATOR)].map(csvCell).join(','));
  return `${[CSV_HEADER.join(','), ...lines].join('\n')}\n`;
}

/** Minimal RFC 4180 reader: quoted cells, doubled quotes, CRLF or LF. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    cell = '';
    if (row.some((value) => value !== '')) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      endRow();
    } else cell += ch;
  }
  if (cell !== '' || row.length) endRow();
  const [header, ...body] = rows;
  if (!header || CSV_HEADER.some((name, i) => header[i] !== name)) throw new Error(`CSV header must be: ${CSV_HEADER.join(',')}`);
  return body.map((cells) => ({ key: cells[0], code: cells[1]?.trim().toUpperCase(), name: cells[2]?.trim(), kind: cells[3]?.trim(), players: Number(cells[4]) }));
}

/** True for a real calendar date written YYYY-MM-DD (2026-02-30 is not one). */
export function isRealDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text ?? '')) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

/** Rows the reviewer left usable; anything else stops the run before it writes. Rows may share a code (merged spellings) when name and kind agree. */
export function validateRows(rows) {
  const kinds = ['PROVINCE', 'SECTOR', 'CLUB'];
  const byCode = new Map();
  for (const row of rows) {
    if (!row.key) throw new Error('A row has no key');
    if (!/^[A-Z0-9_-]{1,40}$/.test(row.code ?? '')) throw new Error(`Row "${row.key}": bad code "${row.code}"`);
    if (!row.name || row.name.length > 120) throw new Error(`Row "${row.key}": name must be 1-120 characters`);
    if (!kinds.includes(row.kind)) throw new Error(`Row "${row.key}": kind must be one of ${kinds.join(', ')}`);
    const seen = byCode.get(row.code);
    if (seen && (seen.name !== row.name || seen.kind !== row.kind)) throw new Error(`Code "${row.code}" is used by rows with a different name or kind`);
    byCode.set(row.code, row);
  }
}

const option = (name) => {
  const at = process.argv.indexOf(name);
  return at >= 0 ? process.argv[at + 1] : undefined;
};

async function propose(db, target) {
  const counted = await db.$queryRawUnsafe(
    `SELECT "club", count(*)::int AS "players" FROM "Player" WHERE "club" IS NOT NULL AND btrim("club") <> '' AND "mergedIntoId" IS NULL GROUP BY "club"`,
  );
  const csv = toCsv(groupClubs(counted));
  const out = option('--out');
  if (out) writeFileSync(out, csv);
  else process.stdout.write(csv);
  console.error(`Dry run on ${target}: nothing written to the database${out ? `; proposal saved to ${out}` : ''}`);
}

/** Same rule as the API: a stint cannot start after today in Vietnam time. Checked before any connection is made. */
export function assertFromDateAllowed(fromDate, now = new Date()) {
  if (!isRealDate(fromDate)) throw new Error('--from-date YYYY-MM-DD (a real date) is required with --apply');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  if (fromDate > today) throw new Error(`--from-date ${fromDate} is after today (${today}, Asia/Ho_Chi_Minh); a stint cannot start in the future`);
}

const SYSTEM_AUDIT = { actorType: 'SYSTEM', actorId: 'system' };

async function apply(db, target, file) {
  const fromDate = option('--from-date');
  if (!isRealDate(fromDate)) throw new Error('--from-date YYYY-MM-DD (a real date) is required with --apply');
  const rows = parseCsv(readFileSync(file, 'utf8'));
  validateRows(rows);
  // One transaction: any refusal rolls everything back, and the run reports why.
  const result = await db.$transaction(async (tx) => {
    const codes = [...new Set(rows.map((row) => row.code))];
    const existing = new Map((await tx.unit.findMany({ where: { code: { in: codes } }, select: { id: true, code: true, isActive: true } })).map((unit) => [unit.code, unit]));
    const inactive = [...existing.values()].filter((unit) => !unit.isActive).map((unit) => unit.code);
    if (inactive.length) throw new Error(`Units switched off, nothing written: ${inactive.join(', ')}`);
    const unitIdByCode = new Map([...existing].map(([code, unit]) => [code, unit.id]));
    const audits = [];
    for (const row of rows) {
      if (unitIdByCode.has(row.code)) continue;
      const created = await tx.unit.create({ data: { code: row.code, name: row.name, kind: row.kind }, select: { id: true } });
      unitIdByCode.set(row.code, created.id);
      audits.push({ ...SYSTEM_AUDIT, action: 'unit.create', entity: 'Unit', entityId: created.id, after: { code: row.code, name: row.name, kind: row.kind, source: 'backfill' } });
    }
    const unitByKey = new Map(rows.map((row) => [row.key, unitIdByCode.get(row.code)]));
    const players = await tx.player.findMany({ where: { unitHistory: { none: {} }, club: { not: null }, mergedIntoId: null }, select: { id: true, club: true } });
    const stints = players.flatMap((player) => {
      const unitId = unitByKey.get(normalizeUnitKey(player.club ?? ''));
      return unitId ? [{ playerId: player.id, unitId, fromDate: new Date(`${fromDate}T00:00:00Z`) }] : [];
    });
    for (let at = 0; at < stints.length; at += CHUNK) await tx.playerUnitHistory.createMany({ data: stints.slice(at, at + CHUNK) });
    for (const stint of stints) {
      audits.push({ ...SYSTEM_AUDIT, action: 'player.unit.add', entity: 'Player', entityId: stint.playerId, after: { unitId: stint.unitId, fromDate, source: 'backfill' } });
    }
    for (let at = 0; at < audits.length; at += CHUNK) await tx.auditLog.createMany({ data: audits.slice(at, at + CHUNK) });
    return { unitsCreated: audits.filter((row) => row.action === 'unit.create').length, stintsCreated: stints.length };
  }, TX_OPTIONS);
  console.log(`Applied on ${target}: ${result.unitsCreated} units created, ${result.stintsCreated} stints created`);
}

async function main() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error('DATABASE_URL required');
  if (option('--apply')) assertFromDateAllowed(option('--from-date'));
  const target = checkTarget(raw, option('--confirm-target'));
  const { createPrismaClient } = await import('../packages/db/dist/index.js');
  const db = createPrismaClient({ connectionString: raw });
  try {
    const file = option('--apply');
    if (file) {
      assertApplyAllowed(target, process.argv.includes('--production'));
      await apply(db, target, file);
    }
    else await propose(db, target);
  } finally {
    await db.$disconnect();
  }
}

/** Compares real paths, so running through a symlink or junction still counts as running this file. */
export function isRunAsScript(entry = process.argv[1], here = fileURLToPath(import.meta.url)) {
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(here);
  } catch {
    return false;
  }
}

if (isRunAsScript()) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
} else if (process.argv[1] && /backfill-units-from-club\.mjs$/.test(process.argv[1])) {
  // The file was named on the command line but the path check did not match: say so instead of exiting silently.
  console.error('backfill-units-from-club: could not tell that this file was started directly; nothing was run');
  process.exit(1);
}
