import { createServer, type Server } from 'node:http';
import { gunzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';

// Opt-in: needs ERROR_TRACKING_BROWSER_DSN=http://public@127.0.0.1:47811/1 in the stack's environment.
test.skip(process.env.E2E_ERROR_TRACKING !== '1', 'Run with E2E_ERROR_TRACKING=1 (see the phase-12 checks)');

const BROWSER_PORT = 47811;
const SERVER_PORT = 47812;
const SENTINEL = 'person@example.test';

/** Local stand-in for the collector: records every envelope; CORS open so the browser SDK can post to it. */
async function startCollector(port: number): Promise<{ server: Server; envelopes: string[] }> {
  const envelopes: string[] = [];
  const server = createServer((req, res) => {
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('access-control-allow-headers', '*');
    if (req.method === 'OPTIONS') return void res.writeHead(204).end();
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks);
      envelopes.push((req.headers['content-encoding'] === 'gzip' ? gunzipSync(raw) : raw).toString('utf8'));
      res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    });
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return { server, envelopes };
}

const errorEvents = (envelopes: string[]) => envelopes.filter((body) => body.includes('"type":"event"'));

test.describe('error tracking with a DSN', () => {
  test('a browser error reaches the collector scrubbed', async ({ page }) => {
    // Only this test needs the browser DSN; the server-hook test below sets its own server DSN.
    test.skip(!process.env.ERROR_TRACKING_BROWSER_DSN, 'Needs ERROR_TRACKING_BROWSER_DSN');
    const collector = await startCollector(BROWSER_PORT);
    try {
      await page.goto('/vi');
      // Errors thrown before the lazy SDK chunk initialised are lost: keep throwing until one arrives.
      await expect
        .poll(async () => {
          await page.evaluate((message) => setTimeout(() => { throw new Error(message); }, 0), SENTINEL);
          return errorEvents(collector.envelopes).length;
        }, { timeout: 30_000, intervals: [500] })
        .toBeGreaterThan(0);
      const body = errorEvents(collector.envelopes)[0] ?? '';
      expect(body).toContain('"type":"Error"');
      expect(body).not.toContain(SENTINEL);
      expect(body).not.toContain('"request"');
      expect(body).not.toContain('"user"');
      // Errors only: no session envelope (it would be sent on every page view) or any other kind.
      expect(collector.envelopes.filter((envelope) => !envelope.includes('"type":"event"'))).toEqual([]);
    } finally {
      await new Promise((resolve) => collector.server.close(resolve));
    }
  });

  test('a failed Next request is reported by the server hook with its route template only', async ({}, testInfo) => {
    // Uses no page and a fixed collector port: one project is enough, and two projects would run it in two workers at once.
    test.skip(testInfo.project.name !== 'desktop', 'Page-independent; runs in the desktop project only');
    const collector = await startCollector(SERVER_PORT);
    const previous = process.env.ERROR_TRACKING_DSN;
    process.env.ERROR_TRACKING_DSN = `http://public@127.0.0.1:${SERVER_PORT}/1`;
    process.env.NEXT_RUNTIME = 'nodejs';
    try {
      const { register, onRequestError } = await import('../../src/instrumentation');
      await register();
      await onRequestError(new Error(SENTINEL), { path: `/vi/players/${SENTINEL}` }, { routePath: '/[locale]/players/[slug]', routeType: 'render' });
      const sdk = await import('@sentry/node');
      await sdk.flush(5_000);
      const body = errorEvents(collector.envelopes)[0] ?? '';
      expect(body).toContain('"route":"/[locale]/players/[slug]"');
      expect(body).not.toContain(SENTINEL);
    } finally {
      if (previous === undefined) delete process.env.ERROR_TRACKING_DSN;
      else process.env.ERROR_TRACKING_DSN = previous;
      await new Promise((resolve) => collector.server.close(resolve));
    }
  });
});

test.describe('error tracking without a DSN', () => {
  test.skip(Boolean(process.env.ERROR_TRACKING_BROWSER_DSN), 'Only meaningful with the DSN unset');

  test('the page makes no third-party request and the CSP names no collector', async ({ page }) => {
    const foreign: string[] = [];
    page.on('request', (request) => {
      const { hostname } = new URL(request.url());
      if (hostname !== 'localhost' && hostname !== '127.0.0.1') foreign.push(request.url());
    });
    const response = await page.goto('/vi');
    await page.waitForLoadState('networkidle');
    expect(foreign).toEqual([]);
    const policy = response?.headers()['content-security-policy'] ?? response?.headers()['content-security-policy-report-only'] ?? '';
    expect(policy).toContain("connect-src 'self';");
  });
});
