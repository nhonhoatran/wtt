#!/usr/bin/env node
// pg_dump -Fc of DATABASE_URL into <out-dir>/<db>-<UTC stamp>.dump + manifest, with retention.
// Counts/migrations are read in the same exported snapshot the dump uses.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { MIGRATIONS_SQL, connArgs, countsSql, detectRunner, dumpFileName, expiredDumps, openPsqlSession, parseArgs, parseCounts, parseMigrations, partialDumps, runWithFileStdin } from './db-dump-tools.mjs';
import { describeDbTarget, isTargetConfirmed } from './print-db-target.mjs';

const SPEC = { 'confirm-target': 'string', via: 'string', container: 'string', 'out-dir': 'string', keep: 'string' };
const STALE_PARTIAL_MS = 60 * 60 * 1000;

async function dumpToFile(runner, target, password, snapshot, partial) {
  const { command, args } = runner.build('pg_dump', ['-Fc', `--snapshot=${snapshot}`, ...connArgs(target, runner), '-d', target.database]);
  const child = spawn(command, args, { env: { ...process.env, ...runner.env(password) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (c) => { stderr += c; });
  const hash = createHash('sha256');
  let bytes = 0;
  child.stdout.on('data', (c) => { hash.update(c); bytes += c.length; });
  const exit = new Promise((resolve) => { child.on('error', (e) => { stderr += e.message; resolve(-1); }); child.on('close', resolve); });
  const pipeError = await pipeline(child.stdout, createWriteStream(partial)).then(() => null, (e) => e.message);
  const code = await exit;
  if (code !== 0 || pipeError) throw new Error(`pg_dump exited ${code}: ${stderr.trim()}${pipeError ? ` (stream: ${pipeError})` : ''}`);
  return { bytes, sha256: hash.digest('hex') };
}

async function validateDump(runner, file) {
  const r = await runWithFileStdin(runner, 'pg_restore', ['--list'], '', file);
  if (r.code !== 0) throw new Error(`pg_restore --list rejected the dump: ${r.stderr}${r.pipeError ? ` (stream: ${r.pipeError})` : ''}`);
}

/** Same db AND same host:port only (manifest decides); stale .partial files older than 1 h go too. */
function applyRetention(outDir, target, keep, keepName) {
  const files = readdirSync(outDir);
  const sameServer = (f) => {
    try { const m = JSON.parse(readFileSync(path.join(outDir, `${f}.json`), 'utf8')); return m.host === target.host && String(m.port) === target.port; } catch { return false; }
  };
  const removed = [];
  for (const f of expiredDumps(files, target.database, keep)) {
    if (f === keepName || !sameServer(f)) continue;
    rmSync(path.join(outDir, f), { force: true });
    rmSync(path.join(outDir, `${f}.json`), { force: true });
    removed.push(f);
  }
  for (const f of partialDumps(files, target.database)) {
    if (Date.now() - statSync(path.join(outDir, f)).mtimeMs > STALE_PARTIAL_MS) { rmSync(path.join(outDir, f), { force: true }); removed.push(f); }
  }
  return removed;
}

async function main() {
  let values;
  try { ({ values } = parseArgs(process.argv.slice(2), SPEC)); } catch (e) { console.error(e.message); process.exit(2); }
  if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
  const raw = process.env.DATABASE_URL;
  if (!raw) { console.error('DATABASE_URL is not set'); process.exit(2); }
  const target = describeDbTarget(raw);
  const password = decodeURIComponent(new URL(raw).password);
  console.log(`DB target: ${target.confirmKey} (user: ${target.user}, password hidden)`);
  if (!isTargetConfirmed(target, values['confirm-target'] ?? process.env.BACKUP_CONFIRM_TARGET)) {
    console.error(`--confirm-target (or BACKUP_CONFIRM_TARGET) must equal "${target.confirmKey}" - refusing to back up`);
    process.exit(3);
  }
  const keep = Number(values.keep ?? 7);
  if (!Number.isInteger(keep) || keep < 1) { console.error('--keep must be an integer >= 1'); process.exit(2); }

  const takenAt = new Date();
  let name;
  try { name = dumpFileName(target.database, takenAt); } catch (e) { console.error(e.message); process.exit(2); }
  const outDir = path.resolve(values['out-dir'] ?? 'backups');
  mkdirSync(outDir, { recursive: true });
  const started = Date.now();
  const finalPath = path.join(outDir, name);
  const partial = `${finalPath}.partial`;
  let session;
  try {
    const runner = detectRunner(values, target, new URL(raw).searchParams.get('sslmode') ?? undefined);
    session = openPsqlSession(runner, target, password, target.database);
    await session.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;');
    const snapshot = await session.query('SELECT pg_export_snapshot();');
    const counts = parseCounts(await session.query(countsSql()));
    const migrationRows = parseMigrations(await session.query(MIGRATIONS_SQL));
    const { bytes, sha256 } = await dumpToFile(runner, target, password, snapshot, partial);
    session.close();
    session = null;
    await validateDump(runner, partial);
    renameSync(partial, finalPath);
    const manifest = { database: target.database, host: target.host, port: target.port, takenAt: takenAt.toISOString(), bytes, sha256, counts, migrations: migrationRows.map((m) => m.name) };
    writeFileSync(`${finalPath}.json`, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`backup ok: ${finalPath} (${bytes} bytes, sha256 ${sha256.slice(0, 12)}..., ${migrationRows.length} migrations, ${Date.now() - started} ms)`);
    console.log(`counts: ${Object.entries(counts).map(([t, n]) => `${t}=${n}`).join(' ')}`);
    try {
      const removed = applyRetention(outDir, target, keep, name);
      if (removed.length) console.log(`retention (keep ${keep}) removed: ${removed.join(', ')}`);
    } catch (e) { console.error(`warning: backup is valid but retention failed: ${e.message}`); }
  } catch (e) {
    rmSync(partial, { force: true });
    console.error(`backup failed: ${e.message}`.replaceAll(password || '\u0000', '***'));
    process.exitCode = 1;
  } finally {
    session?.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
