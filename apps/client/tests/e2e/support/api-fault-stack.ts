import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

interface Rule { pathIncludes: string; status: number; expiresAt: number }

export interface FaultStack {
  /** A second Next server whose API calls go through the fault proxy; the main e2e stack is untouched. */
  siteUrl: string;
  /** Answers requests whose path contains `pathIncludes` with `status` until `ttlMs` is over (rules expire on their own). */
  fail: (pathIncludes: string, status: number, ttlMs: number) => void;
  clear: () => void;
  stop: () => Promise<void>;
}

const freePort = (): Promise<number> => new Promise((resolve, reject) => {
  const probe = createServer().listen(0, () => {
    const { port } = probe.address() as AddressInfo;
    probe.close(() => resolve(port));
  }).on('error', reject);
});

function startProxy(upstream: URL, rules: Rule[]): Promise<Server> {
  const server = createServer((req, res) => {
    const now = Date.now();
    const hit = rules.find((rule) => rule.expiresAt > now && (req.url ?? '').includes(rule.pathIncludes));
    if (hit) {
      res.writeHead(hit.status, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'injected fault' }));
      req.resume();
      return;
    }
    const forward = httpRequest({ host: upstream.hostname, port: upstream.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    forward.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    req.pipe(forward);
  });
  return new Promise((resolve, reject) => server.listen(0, () => resolve(server)).on('error', reject));
}

function killTree(child: ChildProcess): void {
  if (child.pid === undefined) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
  else child.kill('SIGTERM');
}

/**
 * Test-only stack for upstream-failure specs: a path-scoped HTTP fault proxy in front of the real API and a second
 * `next start` (same build) that reads the API through it. Nothing shared is changed, no schema change, and a crash
 * leaves nothing behind (rules live in memory, the child dies with the run).
 */
export async function startFaultStack(): Promise<FaultStack> {
  const rules: Rule[] = [];
  const proxy = await startProxy(new URL(process.env.API_INTERNAL_URL!), rules);
  const port = await freePort();
  const siteUrl = `http://localhost:${port}`;
  const child = spawn('pnpm', ['exec', 'next', 'start', '--port', String(port)], {
    cwd: process.cwd(), stdio: 'ignore', windowsHide: true, shell: process.platform === 'win32',
    env: {
      ...process.env, NODE_ENV: 'production', API_FETCH_TIMEOUT_MS: '5000',
      API_INTERNAL_URL: `http://localhost:${(proxy.address() as AddressInfo).port}`, PUBLIC_SITE_URL: siteUrl, REVALIDATE_ALLOWED_HOSTS: `localhost:${port}`,
    },
  });
  const stop = async () => {
    killTree(child);
    await new Promise<void>((resolve) => proxy.close(() => resolve()));
  };
  try {
    const deadline = Date.now() + 90_000;
    for (;;) {
      if (await fetch(`${siteUrl}/api/health`).then((r) => r.ok, () => false)) break;
      if (Date.now() > deadline) throw new Error('fault stack: second Next server did not start');
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  } catch (error) {
    await stop();
    throw error;
  }
  return {
    siteUrl,
    fail: (pathIncludes, status, ttlMs) => { rules.push({ pathIncludes, status, expiresAt: Date.now() + ttlMs }); },
    clear: () => { rules.length = 0; },
    stop,
  };
}
