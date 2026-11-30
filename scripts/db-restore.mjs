#!/usr/bin/env node
// Restores a db-backup dump into a NEW database (never overwrites), then verifies
// _prisma_migrations and key-table counts against the manifest. --drill drops the DB afterwards.
// Exit codes: 2 usage/manifest/dump problem, 3 not confirmed, 4 verification mismatch, 5 drill drop failed, 1 other.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { MIGRATIONS_SQL, checkMigrations, compareCounts, connArgs, countsSql, detectRunner, dumpFileProblems, manifestProblems, parseArgs, parseCounts, parseMigrations, psqlOnce, restoreNameProblem, runWithFileStdin } from './db-dump-tools.mjs';
import { describeDbTarget } from './print-db-target.mjs';

const SPEC = { file: 'string', into: 'string', drill: 'boolean', 'confirm-target': 'string', via: 'string', container: 'string' };

function fail(code, message) { console.error(message); process.exit(code); }

async function confirmTyped(expected, given) {
  if (given !== undefined) return given.trim() === expected;
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { return (await rl.question(`Type "${expected}" to restore into that new database: `)).trim() === expected; } finally { rl.close(); }
}

async function main() {
  let values;
  try { ({ values } = parseArgs(process.argv.slice(2), SPEC)); } catch (e) { fail(2, e.message); }
  if (!values.file || !values.into) fail(2, 'usage: db-restore --file <dump> --into <new_db_name> [--drill] [--confirm-target host:port/<into>] [--via local|docker] [--container name]');
  const manifestPath = `${values.file}.json`;
  if (!existsSync(values.file) || !existsSync(manifestPath)) fail(2, `dump or manifest missing: ${values.file}(.json)`);
  let manifest;
  try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); } catch (e) { fail(2, `unreadable manifest: ${e.message}`); }
  const shape = manifestProblems(manifest);
  if (shape.length) fail(2, shape.join('; '));
  if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
  const raw = process.env.DATABASE_URL;
  if (!raw) fail(2, 'DATABASE_URL is not set');
  const target = describeDbTarget(raw);
  const password = decodeURIComponent(new URL(raw).password);
  const problem = restoreNameProblem(values.into, manifest.database, target.database, values.drill === true);
  if (problem) fail(2, problem);
  const fileProblems = await dumpFileProblems(values.file, manifest);
  if (fileProblems.length) fail(2, `dump does not match its manifest: ${fileProblems.join('; ')}`);
  const expected = `${target.host}:${target.port}/${values.into}`;
  console.log(`Restore target: ${expected} (user: ${target.user}, password hidden), source ${path.basename(values.file)} (size and sha256 match manifest)`);
  if (!(await confirmTyped(expected, values['confirm-target']))) fail(3, `typed confirmation must equal "${expected}" - refusing to restore`);

  let created = false;
  let runner;
  let mismatch = false;
  let dropFailed = false;
  const drop = () => psqlOnce(runner, target, password, target.database, `DROP DATABASE "${values.into}" WITH (FORCE);`);
  const onSigint = () => {
    try { if (values.drill) { drop(); console.error(`interrupted; drill database ${values.into} dropped`); } else console.error(`interrupted; database ${values.into} is incomplete - drop it: DROP DATABASE "${values.into}";`); } catch (e) { console.error(`interrupted; drop failed: ${e.message}`); }
    process.exit(130);
  };
  const started = Date.now();
  try {
    runner = detectRunner(values, target, new URL(raw).searchParams.get('sslmode') ?? undefined);
    const exists = psqlOnce(runner, target, password, target.database, `SELECT 1 FROM pg_database WHERE datname = '${values.into}';`);
    if (exists) throw new Error(`database ${values.into} already exists - restore only into a new name`);
    psqlOnce(runner, target, password, target.database, `CREATE DATABASE "${values.into}";`);
    created = true;
    process.once('SIGINT', onSigint);
    const r = await runWithFileStdin(runner, 'pg_restore', ['--no-owner', '--no-privileges', '--exit-on-error', ...connArgs(target, runner), '-d', values.into], password, values.file);
    if (r.code !== 0 || r.pipeError) throw new Error(`pg_restore exited ${r.code}: ${r.stderr}${r.pipeError ? ` (stream: ${r.pipeError})` : ''}`);
    const rows = parseMigrations(psqlOnce(runner, target, password, values.into, MIGRATIONS_SQL));
    const counts = parseCounts(psqlOnce(runner, target, password, values.into, countsSql()));
    const problems = checkMigrations(rows, manifest.migrations);
    const bad = compareCounts(manifest.counts, counts);
    console.log(`migrations: ${rows.length} restored / ${manifest.migrations.length} expected`);
    for (const [t, n] of Object.entries(manifest.counts)) console.log(`  ${t.padEnd(16)} expected ${n} actual ${counts[t]}`);
    for (const p of problems) console.error(`MISMATCH ${p}`);
    for (const b of bad) console.error(`MISMATCH ${b.table}: expected ${b.expected}, actual ${b.actual}`);
    mismatch = problems.length > 0 || bad.length > 0;
    console.log(mismatch ? 'verify FAILED' : `verify ok (${Date.now() - started} ms)`);
  } catch (e) {
    console.error(`restore failed: ${e.message}`.replaceAll(password || '\u0000', '***'));
    if (created && !values.drill) console.error(`database ${values.into} was created and is incomplete; drop it: DROP DATABASE "${values.into}";`);
    process.exitCode = 1;
  } finally {
    process.removeListener('SIGINT', onSigint);
    if (values.drill && created && runner) {
      try { drop(); console.log(`drill database ${values.into} dropped`); } catch (e) { dropFailed = true; console.error(`drill drop failed, drop it manually: DROP DATABASE "${values.into}"; (${e.message})`); }
    }
  }
  if (dropFailed) process.exitCode = 5;
  else if (mismatch) process.exitCode = 4;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
