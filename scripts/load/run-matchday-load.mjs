import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertFreePorts, command, ready, startNode, stopProcess, waitFor } from '../admin-full-flow-process.mjs';

export const LOAD_PORTS = { api: 3431, worker: 3432, client: 3433 };
const root = path.resolve(import.meta.dirname, '../..');

/** The run writes real data: refuse anything but a confirmed local *_test database and the test queue namespace. */
export function confirmLoadTarget(env) {
  let database, redis;
  try { database = new URL(env.DATABASE_URL ?? ''); redis = new URL(env.REDIS_URL ?? ''); }
  catch { throw new Error('DATABASE_URL and REDIS_URL must be set (load the test env file first)'); }
  const target = `${database.hostname}:${database.port || '5432'}${database.pathname}`;
  if (!['postgres:', 'postgresql:'].includes(database.protocol) || !['localhost', '127.0.0.1'].includes(database.hostname)
    || !/^\/[a-z][a-z0-9_]*_test$/.test(database.pathname) || env.MIGRATE_CONFIRM_TARGET !== target
    || env.APP_ENV !== 'test' || env.QUEUE_PREFIX !== 'kamito-tt:test') {
    throw new Error('Refusing: the load run needs a confirmed local *_test database, MIGRATE_CONFIRM_TARGET, APP_ENV=test and QUEUE_PREFIX=kamito-tt:test');
  }
  if (!['localhost', '127.0.0.1'].includes(redis.hostname)) throw new Error('Refusing: the load run needs a local Redis');
  return target;
}

export function buildRunEnv(source, directory) {
  const base = `http://localhost:${LOAD_PORTS.client}`;
  return {
    ...source, TZ: 'UTC', LOG_LEVEL: 'info', API_PORT: String(LOAD_PORTS.api),
    API_INTERNAL_URL: `http://localhost:${LOAD_PORTS.api}`,
    PUBLIC_SITE_URL: base, CLIENT_INTERNAL_URL: base, REVALIDATE_ALLOWED_HOSTS: `localhost:${LOAD_PORTS.client}`,
    API_FETCH_TIMEOUT_MS: '5000', PUBLIC_REVALIDATE_SECONDS: '300', MATCHDAY_REVALIDATE_SECONDS: '30',
    STORAGE_DRIVER: 'local', UPLOAD_LOCAL_DIR: path.join(directory, 'uploads'),
    E2E_LOAD_WORLD_FILE: path.join(directory, 'world.json'),
  };
}

/** Upstream API reads made by the client: public API lines in the API log minus the k6 direct-API scenario. */
export function countUpstream(apiLog, directRequests) {
  const publicLines = apiLog.split('\n').filter((line) => line.includes('"route":"/api/v1/public/')).length;
  return Math.max(0, publicLines - directRequests);
}

export function summaryMarkdown(summary, meta) {
  const fmt = (n) => (n == null ? '-' : n.toFixed(0));
  const rows = Object.entries(summary.endpoints).filter(([, s]) => s)
    .map(([name, s]) => `| ${name} | ${s.count} | ${fmt(s.p50)} | ${fmt(s.p95)} | ${fmt(s.p99)} | ${fmt(s.max)} |`);
  const c = summary.counters;
  const pages = Object.entries(summary.endpoints).filter(([n, s]) => n.startsWith('site_') && s).reduce((sum, [, s]) => sum + s.count, 0);
  return [
    `# k6 match-day churn: ${meta.label}`, '',
    `- Run: ${meta.runId}; DB target ${meta.target}; ${meta.vus} reader VUs; commit ${meta.commit}`,
    `- Machine: ${meta.machine}. Other containers (under30ss-*, ai-gateway-*) were also running, so absolute numbers are indicative only.`,
    `- Duration: ${(summary.durationMs / 1000).toFixed(0)} s`, '',
    '| endpoint | requests | p50 ms | p95 ms | p99 ms | max ms |', '|---|---|---|---|---|---|', ...rows, '',
    `- 429: ${c.status_429}; 5xx: ${c.status_5xx}; DB_BUSY_RETRY: ${c.db_busy_retry}; churn conflicts (409): ${c.churn_conflicts}`,
    `- Churn writes ok: ${c.churn_saves} saves, ${c.churn_confirms} confirms`,
    `- Site page renders: ${pages}; upstream public API calls from the client: ${meta.upstream}; per page render: ${pages ? (meta.upstream / pages).toFixed(3) : '-'}`, '',
  ].join('\n');
}

const wsl = (args) => spawnSync('wsl.exe', ['-e', ...args], { encoding: 'utf8' });

/** The k6 container must reach Windows-hosted services: try localhost, then the WSL gateway (NAT mode). */
export function findHostFromContainer(port) {
  const gateway = wsl(['sh', '-c', "ip route show default | awk '{print $3}'"]).stdout.trim();
  for (const host of ['localhost', gateway].filter(Boolean)) {
    const probe = wsl(['docker', 'run', '--rm', '--network', 'host', '--entrypoint', 'wget', 'grafana/k6', '-q', '-O', '/dev/null', '-T', '4', `http://${host}:${port}/api/health`]);
    if (probe.status === 0) return host;
  }
  throw new Error('The k6 container cannot reach the Windows-hosted services (tried localhost and the WSL gateway)');
}

/** Runs k6 in a named container so an interruption can remove it; resolves with the exit status and output. */
function runK6(containerName, dockerArgs, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn('wsl.exe', ['-e', 'docker', 'run', '--rm', '--name', containerName, ...dockerArgs], { windowsHide: true });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    const onAbort = () => { wsl(['docker', 'rm', '-f', containerName]); reject(new Error('k6 run interrupted')); };
    signal.addEventListener('abort', onAbort, { once: true });
    child.once('error', reject);
    child.once('close', (status) => { signal.removeEventListener('abort', onAbort); resolve({ status, out }); });
  });
}

const flag = (args, name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

async function main(args) {
  const target = confirmLoadTarget(process.env);
  console.log(`Load target: ${target} (redis ${new URL(process.env.REDIS_URL).host}, queue ${process.env.QUEUE_PREFIX})`);
  const label = flag(args, 'label') ?? 'run';
  const quick = args.includes('--quick');
  await assertFreePorts(Object.values(LOAD_PORTS));
  const runId = `${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12)}-${label}`;
  const directory = path.join(root, 'test-results', `load-${runId}`);
  await mkdir(directory, { recursive: true });
  const env = buildRunEnv(process.env, directory);
  const requireApi = createRequire(path.join(root, 'apps/api/package.json'));
  const requireClient = createRequire(path.join(root, 'apps/client/package.json'));
  const vitest = path.join(path.dirname(requireApi.resolve('vitest/package.json')), 'vitest.mjs');
  const next = requireClient.resolve('next/dist/bin/next');
  const apiCwd = path.join(root, 'apps/api');
  // SIGINT/SIGTERM stop the run; the finally block below still stops the services and runs the cleanup seed.
  const interruption = new AbortController();
  const onSignal = () => interruption.abort(new Error('Load run interrupted'));
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  const seed = (name, signal = interruption.signal) => command(name, [vitest, 'run', '-c', 'vitest.playwright.config.ts', `test/playwright/${name}.seed.ts`], { cwd: apiCwd, env, directory, signal: signal ?? undefined });
  const services = [];
  let seeded = false, failure;
  try {
    if (!args.includes('--skip-build')) await command('build', [path.join(root, 'node_modules/turbo/bin/turbo'), 'run', 'build', '--env-mode=loose'], { cwd: root, env, directory, signal: interruption.signal });
    seeded = true;
    await seed('matchday-load');
    const prod = { ...env, NODE_ENV: 'production' };
    services.push(startNode('api', ['dist/main.js'], { cwd: apiCwd, env: prod, directory }));
    services.push(startNode('worker', ['dist/main.js'], { cwd: path.join(root, 'apps/worker'), env: { ...prod, LOG_LEVEL: 'warn' }, directory }));
    services.push(startNode('client', [next, 'start', '--port', String(LOAD_PORTS.client)], { cwd: path.join(root, 'apps/client'), env: prod, directory }));
    await waitFor(async () => (await Promise.all([ready(`${env.API_INTERNAL_URL}/api/v1/health/ready`), ready(`${env.PUBLIC_SITE_URL}/api/health`)])).every(Boolean), services, 'API and client', 120_000, interruption.signal);
    const host = findHostFromContainer(LOAD_PORTS.client);
    const k6Env = { WORLD_FILE: '/w/' + path.relative(root, path.join(directory, 'world.json')).replaceAll('\\', '/'),
      SITE_URL: `http://${host}:${LOAD_PORTS.client}`, API_URL: `http://${host}:${LOAD_PORTS.api}`, SSR_SECRET: env.SSR_INTERNAL_SECRET,
      SUMMARY_FILE: '/w/' + path.relative(root, path.join(directory, 'k6-summary.json')).replaceAll('\\', '/'),
      ...(quick ? { READER_VUS: '20', RAMP: '10s', HOLD: '20s', CHURN_DURATION: '30s' } : {}), ...(flag(args, 'vus') ? { READER_VUS: flag(args, 'vus') } : {}), ...(flag(args, 'reader-pages') ? { READER_PAGES: flag(args, 'reader-pages') } : {}) };
    const mount = '/mnt/' + root[0].toLowerCase() + root.slice(2).replaceAll('\\', '/');
    const k6 = await runK6(`k6-${runId}`, ['--network', 'host', '-v', `${mount}:/w`, ...Object.entries(k6Env).flatMap(([k, v]) => ['-e', `${k}=${v}`]), 'grafana/k6', 'run', '/w/scripts/load/matchday-churn.k6.js'], interruption.signal);
    await writeFile(path.join(directory, 'k6-output.txt'), k6.out.replaceAll(env.SSR_INTERNAL_SECRET, '***'));
    if (k6.status !== 0) throw new Error(`k6 exited ${k6.status}; see ${path.join(directory, 'k6-output.txt')}`);
    const summary = JSON.parse(await readFile(path.join(directory, 'k6-summary.json'), 'utf8'));
    const commit = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
    const dirty = spawnSync('git', ['status', '--porcelain', '--', 'apps', 'packages'], { cwd: root, encoding: 'utf8' }).stdout.trim() ? '+edits' : '';
    await stopProcess(services[0]); // flush api.log before counting
    const upstream = countUpstream(await readFile(path.join(directory, 'api.log'), 'utf8'), summary.counters.api_direct_requests);
    const markdown = summaryMarkdown(summary, { label, runId, target, vus: k6Env.READER_VUS ?? 200, commit: commit + dirty, upstream,
      machine: `${os.cpus().length} logical CPUs, ${(os.totalmem() / 2 ** 30).toFixed(0)} GB RAM, ${os.platform()}` });
    await writeFile(path.join(directory, 'report.md'), markdown);
    if (flag(args, 'report')) await writeFile(flag(args, 'report'), markdown);
    console.log(markdown);
  } catch (error) { failure = error; }
  finally {
    await Promise.allSettled(services.map(stopProcess));
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    if (seeded) { try { await seed('matchday-load.cleanup', null); } catch (error) { failure ??= error; } }
  }
  if (failure) { console.error(failure.message); process.exitCode = 1; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
