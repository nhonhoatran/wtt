import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AuthTestKit } from '../support/auth-test-kit.js';
import { setupLiveWorld, type LiveWorld } from '../support/live-point-world.js';
import { assertPublishingTestTarget } from '../support/publishing-test-safety.js';

const root = path.resolve(import.meta.dirname, '../../../..');
const directory = path.join(root, 'test-results', `mobile-m2-real-${randomUUID()}`);
const originalPrefix = process.env.QUEUE_PREFIX;
let prefix: string | undefined;
let kit: AuthTestKit | undefined;
let world: LiveWorld | undefined;
let siteProcess: ChildProcess | undefined;
let apiPort: number;
let site: URL;
let preview: URL;
let replacement: string;
let nextDone: Promise<number | null> | undefined;

function origin(raw: string | undefined, fallback: string): URL {
  const value = new URL(raw ?? fallback);
  if (!['localhost', '127.0.0.1'].includes(value.hostname) || value.protocol !== 'http:'
    || value.username || value.password || value.pathname !== '/' || value.search || value.hash)
    throw new Error('The browser probe requires loopback HTTP origins');
  return value;
}
async function free(port: number) {
  await new Promise<void>((resolve, reject) => {
    const server = net.createServer();
    server.once('error', () => reject(new Error(`Port ${port} is occupied; refusing to reuse it`)));
    server.listen({ port, host: '::', exclusive: true }, () => server.close(() => resolve()));
  });
}
function child(name: string, args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  const process = spawn(globalThis.process.execPath, args, { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  process.stdout?.on('data', (chunk: Buffer) => { output += chunk.toString(); });
  process.stderr?.on('data', (chunk: Buffer) => { output += chunk.toString(); });
  const done = new Promise<number | null>((resolve, reject) => {
    process.once('error', reject);
    process.once('close', async (code) => {
      await writeFile(path.join(directory, `${name}.log`), output);
      resolve(code);
    });
  });
  return { process, done };
}
async function stop(process: ChildProcess | undefined) {
  if (!process || process.exitCode !== null || !process.pid) return;
  if (globalThis.process.platform === 'win32') {
    const killer = spawn('taskkill.exe', ['/PID', String(process.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    await new Promise<void>((resolve, reject) => { killer.once('error', reject); killer.once('close', () => resolve()); });
  } else process.kill('SIGTERM');
  await Promise.race([new Promise<void>((resolve) => process.once('close', () => resolve())), delay(5000)]);
  if (process.exitCode === null && process.signalCode === null) process.kill('SIGKILL');
}

beforeAll(async () => {
  assertPublishingTestTarget(process.env);
  const redis = new URL(process.env.REDIS_URL ?? '');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(redis.hostname) || !['redis:', 'rediss:'].includes(redis.protocol))
    throw new Error('The browser probe requires local Redis');
  if (process.env.MOBILE_BROWSER_RUN !== '1') throw new Error('Set MOBILE_BROWSER_RUN=1 to run this explicit browser fixture');
  site = origin(process.env.MOBILE_SITE_URL, 'http://localhost:3101');
  preview = origin(process.env.MOBILE_PREVIEW_URL, 'http://localhost:8082');
  apiPort = Number(process.env.MOBILE_API_PORT ?? '35431');
  if (!Number.isInteger(apiPort) || apiPort < 1024 || apiPort > 65535) throw new Error('Invalid MOBILE_API_PORT');
  await free(apiPort);
  await free(Number(site.port));
  await mkdir(directory, { recursive: true });
  prefix = `${originalPrefix}:mobile-browser:${randomUUID()}`;
  process.env.QUEUE_PREFIX = prefix;
  kit = await AuthTestKit.start();
  world = await setupLiveWorld(kit, 'GAME');
  for (const [index, id] of [world.tm.matchA, world.tm.matchB, world.matchC, world.matchD].entries()) {
    await kit.prisma.match.update({ where: { id }, data: {
      scheduledAt: new Date(Date.UTC(2099, 4, 1, 2, index * 30)), orderInSession: index + 1,
    } });
  }
  await kit.prisma.user.update({ where: { id: world.umpA.id }, data: {
    mustChangePassword: true, tempPasswordExpiresAt: new Date(Date.now() + 3_600_000),
  } });
  replacement = `Changed-${world.umpA.password}`;
  await kit.app.listen(apiPort, '127.0.0.1');
  const childEnv = { ...process.env, NODE_ENV: 'development',
    API_INTERNAL_URL: `http://127.0.0.1:${apiPort}`, PUBLIC_SITE_URL: site.origin,
    CLIENT_INTERNAL_URL: site.origin, REVALIDATE_ALLOWED_HOSTS: site.host,
  };
  const next = child('next', ['node_modules/next/dist/bin/next', 'dev', '-p', site.port], path.join(root, 'apps/client'), childEnv);
  siteProcess = next.process;
  nextDone = next.done;
  const deadline = Date.now() + 150_000;
  let ready = false;
  while (Date.now() < deadline) {
    if (siteProcess.exitCode !== null) throw new Error('Owned Next server exited; inspect its log');
    try {
      const response = await fetch(`${site.origin}/api/mobile/staff/v1/auth/me`, { signal: AbortSignal.timeout(15_000) });
      if (response.status === 401) { ready = true; break; }
    } catch { /* Next is still compiling. */ }
    await delay(250);
  }
  if (!ready) throw new Error('Owned Next mobile gateway did not become ready');
  await writeFile(path.join(directory, 'target.json'), JSON.stringify({
    apiPort, site: site.origin, preview: preview.origin, database: process.env.MIGRATE_CONFIRM_TARGET,
  }, null, 2));
}, 210_000);

afterAll(async () => {
  try {
    await stop(siteProcess);
    await nextDone;
    try { await world?.sf.cleanup(); }
    finally { await kit?.close(); }
    if (prefix) {
      const redis = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: 1 });
      try {
        let cursor = '0';
        do {
          const [next, keys] = await redis.scan(cursor, 'MATCH', `${prefix}:*`, 'COUNT', 100);
          if (keys.length) await redis.del(...keys);
          cursor = next;
        } while (cursor !== '0');
      } finally { await redis.quit(); }
    }
  } finally { process.env.QUEUE_PREFIX = originalPrefix; }
}, 120_000);

async function flow(mode: 'GAME' | 'POINT', matchId: string) {
  const runner = child(mode.toLowerCase(), ['tests/umpire-real-flow.mjs'], path.join(root, 'apps/mobile'), {
    ...process.env, MOBILE_PREVIEW_URL: preview.origin, MOBILE_SITE_URL: site.origin,
    MOBILE_REAL_FLOW: JSON.stringify({
      mode, matchId, eventSlug: world!.slug, user: world!.umpA,
      password: mode === 'GAME' ? world!.umpA.password : replacement,
      replacement, target: world!.target, need: world!.need, directory,
    }),
  });
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    const timedOut = new Promise<never>((_, reject) => {
      deadline = setTimeout(() => reject(new Error(`${mode} browser flow exceeded 150 seconds`)), 150_000);
    });
    expect(await Promise.race([runner.done, timedOut]), `${mode} browser flow; inspect ${directory}`).toBe(0);
  } finally { clearTimeout(deadline); await stop(runner.process); }
  const result = await kit!.prisma.match.findUniqueOrThrow({ where: { id: matchId }, include: { games: true } });
  expect(result).toMatchObject({ status: 'OFFICIAL', winnerSide: 1, games1: world!.need, games2: 0, umpireUserId: world!.umpA.id });
  expect(result.finishedAt).not.toBeNull();
  expect(result.games).toHaveLength(world!.need);
}

it('runs public browsing, GAME/password rotation and POINT/offline scoring through the real mobile gateway', async () => {
  await flow('GAME', world!.tm.matchA);
  expect((await kit!.prisma.user.findUniqueOrThrow({ where: { id: world!.umpA.id } })).mustChangePassword).toBe(false);
  await world!.mode('POINT');
  await flow('POINT', world!.matchC);
  const points = await kit!.prisma.matchPoint.findMany({ where: { matchId: world!.matchC }, orderBy: { seq: 'asc' } });
  expect(points.map((point) => point.kind)).toEqual(['POINT', 'UNDO', 'SET', 'POINT', 'POINT', ...Array(world!.need - 1).fill('SET')]);
  expect(new Set(points.map((point) => point.clientKey)).size).toBe(points.length);
}, 360_000);
