// Shared helpers for db-backup.mjs / db-restore.mjs. Pure parts are unit tested;
// the process runners shell out to pg tools locally or inside the Postgres container
// (docker, or docker through wsl.exe). Every pg tool runs with -w (never prompts).
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';

export const KEY_TABLES = ['AppSetting', 'User', 'AuditLog', 'Event', 'SubEvent', 'Player', 'Entry', 'Draw', 'Match', 'Game', 'GroupStanding', 'RankingSnapshot', 'MediaAsset', 'PublicUser', 'PlayerClaim', 'Registration'];
export const END_MARK = '__END__';
const QUERY_TIMEOUT_MS = 60_000;
const SAFE_DB = /^[A-Za-z0-9_-]+$/;
const SAFE_CONTAINER = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

/** spec: { name: 'string' | 'boolean' }. Returns { values, positional }; throws on unknown flag / missing value. */
export function parseArgs(argv, spec) {
  const values = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) throw new Error(`unexpected argument ${arg}`);
    const [rawName, inline] = arg.slice(2).split(/=(.*)/s);
    const type = spec[rawName];
    if (!type) throw new Error(`unknown flag --${rawName}`);
    if (type === 'boolean') { values[rawName] = true; continue; }
    const value = inline ?? argv[++i];
    if (value === undefined || (inline === undefined && value.startsWith('--'))) throw new Error(`--${rawName} needs a value`);
    values[rawName] = value;
  }
  return { values };
}

const pad = (n, w = 2) => String(n).padStart(w, '0');
/** `<db>-YYYYMMDD-HHmmssSSS.dump` (UTC); refuses names that could escape the out dir. */
export function dumpFileName(db, d) {
  if (!SAFE_DB.test(db)) throw new Error(`database name "${db}" is not safe for a file name (allowed: A-Z a-z 0-9 _ -)`);
  return `${db}-${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}${pad(d.getUTCMilliseconds(), 3)}.dump`;
}

const dumpPattern = (db, suffix) => new RegExp(`^${db.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-\\d{8}-\\d{6}(\\d{3})?\\.dump${suffix}$`);
export function expiredDumps(fileNames, db, keep) {
  const pattern = dumpPattern(db, '');
  return fileNames.filter((f) => pattern.test(f)).sort().reverse().slice(Math.max(0, keep));
}
export const partialDumps = (fileNames, db) => fileNames.filter((f) => dumpPattern(db, '\\.partial').test(f));

/** Returns { inContainer, env(password), build(tool, args) -> { command, args } }. */
export function pgRunner({ via, container, platform = process.platform, hasDocker = false, hasLocal = false, sslmode }) {
  const mode = via ?? (hasLocal ? 'local' : 'docker');
  if (mode === 'local') {
    return { inContainer: false, env: (password) => ({ PGPASSWORD: password, ...(sslmode ? { PGSSLMODE: sslmode } : {}) }), build: (tool, args) => ({ command: tool, args: ['-w', ...args] }) };
  }
  if (!container || !SAFE_CONTAINER.test(container)) throw new Error('docker mode needs a valid container name (--container or published-port match)');
  const viaWsl = platform === 'win32' && !hasDocker;
  const prefix = ['exec', '-i', '-e', 'PGPASSWORD', container];
  return {
    inContainer: true,
    env: (password) => (viaWsl
      ? { PGPASSWORD: password, WSLENV: [process.env.WSLENV, 'PGPASSWORD/u'].filter(Boolean).join(':') }
      : { PGPASSWORD: password }),
    build: (tool, args) => (viaWsl
      ? { command: 'wsl.exe', args: ['-e', 'docker', ...prefix, tool, '-w', ...args] }
      : { command: 'docker', args: [...prefix, tool, '-w', ...args] }),
  };
}

export function connArgs(target, runner) {
  return runner.inContainer
    ? ['-h', '127.0.0.1', '-p', '5432', '-U', target.user]
    : ['-h', target.host, '-p', target.port, '-U', target.user];
}

export function compareCounts(expected, actual) {
  return [...new Set([...Object.keys(expected), ...Object.keys(actual)])]
    .filter((table) => expected[table] !== actual[table]).map((table) => ({ table, expected: expected[table], actual: actual[table] }));
}

export function checkMigrations(rows, expectedNames) {
  const problems = rows.flatMap((r) => [!r.finished && `migration ${r.name} not finished`, r.rolledBack && `migration ${r.name} rolled back`].filter(Boolean));
  const have = new Set(rows.map((r) => r.name));
  const want = new Set(expectedNames);
  for (const n of want) if (!have.has(n)) problems.push(`migration ${n} missing`);
  for (const n of have) if (!want.has(n)) problems.push(`migration ${n} unexpected`);
  return problems;
}

export function restoreNameProblem(into, sourceDb, urlDb, drill) {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(into ?? '')) return `--into "${into}" must match ^[a-z][a-z0-9_]{0,62}$`;
  if (into === sourceDb) return '--into must differ from the source database';
  if (into === urlDb) return '--into must differ from the DATABASE_URL database';
  if (drill && !into.endsWith('_restore_drill_test')) return '--drill requires a name ending in _restore_drill_test';
  return null;
}

export function manifestProblems(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return ['manifest is not an object'];
  const p = [];
  if (typeof m.database !== 'string' || !m.database) p.push('database');
  if (!m.counts || typeof m.counts !== 'object' || Object.values(m.counts).some((n) => !Number.isInteger(n))) p.push('counts');
  if (!Array.isArray(m.migrations) || m.migrations.some((n) => typeof n !== 'string')) p.push('migrations');
  if (typeof m.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(m.sha256)) p.push('sha256');
  if (!Number.isInteger(m.bytes) || m.bytes < 0) p.push('bytes');
  return p.length ? [`manifest invalid fields: ${p.join(', ')}`] : [];
}

/** Compares the dump file with manifest bytes + sha256; returns problems (empty = ok). */
export async function dumpFileProblems(file, manifest) {
  if (statSync(file).size !== manifest.bytes) return [`size ${statSync(file).size} differs from manifest bytes ${manifest.bytes}`];
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  const actual = hash.digest('hex');
  return actual === manifest.sha256 ? [] : [`sha256 ${actual} differs from manifest ${manifest.sha256}`];
}

export const countsSql = () => `${KEY_TABLES.map((t) => `SELECT '${t}', count(*) FROM "${t}"`).join(' UNION ALL ')};`;
export const MIGRATIONS_SQL = 'SELECT migration_name, finished_at IS NOT NULL, rolled_back_at IS NOT NULL FROM _prisma_migrations ORDER BY migration_name;';
const lines = (text) => text.split(/\r?\n/).filter(Boolean);
export function parseCounts(text) {
  return Object.fromEntries(lines(text).map((l) => { const [t, n] = l.split('|'); return [t, Number(n)]; }));
}
export function parseMigrations(text) {
  return lines(text).map((l) => { const [name, f, r] = l.split('|'); return { name, finished: f === 't', rolledBack: r === 't' }; });
}

const PSQL_FLAGS = ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'];
/** One-shot psql (sql on stdin). Throws with stderr on failure. */
export function psqlOnce(runner, target, password, database, sql) {
  const { command, args } = runner.build('psql', [...PSQL_FLAGS, ...connArgs(target, runner), '-d', database]);
  const r = spawnSync(command, args, { input: sql, encoding: 'utf8', timeout: QUERY_TIMEOUT_MS, env: { ...process.env, ...runner.env(password) } });
  if (r.status !== 0) throw new Error(`psql failed: ${(r.stderr || r.error?.message || '').trim()}`);
  return r.stdout.trim();
}

/** Runs a pg tool with `file` piped to stdin; resolves { code, stderr, pipeError }. */
export async function runWithFileStdin(runner, tool, toolArgs, password, file) {
  const { command, args } = runner.build(tool, toolArgs);
  const child = spawn(command, args, { env: { ...process.env, ...runner.env(password) }, stdio: ['pipe', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (c) => { stderr += c; });
  const exit = new Promise((resolve) => { child.on('error', (e) => { stderr += e.message; resolve(-1); }); child.on('close', resolve); });
  const pipeError = await pipeline(createReadStream(file), child.stdin).then(() => null, (e) => e.message);
  return { code: await exit, stderr: stderr.trim(), pipeError };
}

/** Long-lived psql whose queries end with \echo __END__ so replies can be delimited. */
export function openPsqlSession(runner, target, password, database) {
  const { command, args } = runner.build('psql', [...PSQL_FLAGS, ...connArgs(target, runner), '-d', database]);
  const child = spawn(command, args, { env: { ...process.env, ...runner.env(password) }, stdio: ['pipe', 'pipe', 'pipe'] });
  let buffer = '';
  let stderr = '';
  let waiter = null;
  let exited = false;
  const finish = (fn, value) => { const w = waiter; waiter = null; clearTimeout(w.timer); fn(value); };
  const settle = () => {
    if (!waiter) return;
    const m = /__END__\r?\n/.exec(buffer);
    if (m) { const text = buffer.slice(0, m.index); buffer = buffer.slice(m.index + m[0].length); finish(waiter.resolve, text.trim()); }
    else if (exited) finish(waiter.reject, new Error(`psql session ended: ${stderr.trim()}`));
  };
  child.stdout.setEncoding('utf8').on('data', (c) => { buffer += c; settle(); });
  child.stderr.setEncoding('utf8').on('data', (c) => { stderr += c; });
  child.on('close', () => { exited = true; settle(); });
  child.on('error', (e) => { stderr += e.message; exited = true; settle(); });
  return {
    query(sql) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { child.kill(); finish(reject, new Error(`psql query timed out after ${QUERY_TIMEOUT_MS} ms`)); }, QUERY_TIMEOUT_MS);
        waiter = { resolve, reject, timer };
        child.stdin.write(`${sql}\n\\echo ${END_MARK}\n`);
        settle();
      });
    },
    close() { child.stdin.end(); },
  };
}

const has = (cmd) => spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0;

/** Picks local/docker (auto: local when pg_dump is on PATH); in docker mode the container must publish the target port. */
export function detectRunner(values, target, sslmode) {
  const hasLocal = has('pg_dump');
  const hasDocker = has('docker');
  const via = values.via ?? (hasLocal ? 'local' : 'docker');
  if (!['local', 'docker'].includes(via)) throw new Error('--via must be local or docker');
  let container = values.container;
  if (container && !SAFE_CONTAINER.test(container)) throw new Error('--container must match ^[A-Za-z0-9][A-Za-z0-9_.-]*$');
  if (via === 'docker') {
    if (!['localhost', '127.0.0.1'].includes(target.host)) throw new Error('docker mode only supports a local DATABASE_URL host; use --via local for remote servers');
    const winWsl = process.platform === 'win32' && !hasDocker;
    const r = spawnSync(winWsl ? 'wsl.exe' : 'docker', [...(winWsl ? ['-e', 'docker'] : []), 'ps', '--filter', `publish=${target.port}`, '--format', '{{.Names}}'], { encoding: 'utf8' });
    const names = (r.stdout ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (r.status !== 0) throw new Error(`docker ps failed: ${(r.stderr ?? '').trim()}`);
    if (container && !names.includes(container)) throw new Error(`container ${container} does not publish port ${target.port} (found: ${names.join(', ') || 'none'})`);
    if (!container && names.length !== 1) throw new Error(`expected exactly one container publishing port ${target.port}, got ${names.length}; pass --container`);
    container ||= names[0];
  }
  const runner = pgRunner({ via, container, platform: process.platform, hasDocker, hasLocal, sslmode });
  console.log(via === 'docker' ? `connection: docker exec ${container} -> 127.0.0.1:5432 (published as ${target.host}:${target.port})` : `connection: local pg tools -> ${target.host}:${target.port}${sslmode ? ` sslmode=${sslmode}` : ''}`);
  return runner;
}
