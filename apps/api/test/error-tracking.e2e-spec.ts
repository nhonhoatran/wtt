import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gunzipSync } from 'node:zlib';
import { BadRequestException, type ArgumentsHost } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { apiErrorReporter, initApiErrorTracking } from '../src/common/error-tracking/api-error-tracking.js';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter.js';

const SENTINEL = 'person@example.test';

/** Local stand-in for the error collector: records every envelope body the SDK posts. */
function startCollector(): Promise<{ server: Server; bodies: string[]; dsn: string }> {
  const bodies: string[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks);
      bodies.push((req.headers['content-encoding'] === 'gzip' ? gunzipSync(raw) : raw).toString('utf8'));
      res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, bodies, dsn: `http://public@127.0.0.1:${(server.address() as AddressInfo).port}/1` });
    });
  });
}

function hostFor(route: string): { host: ArgumentsHost; status: () => number } {
  let code = 0;
  const res = { set: () => res, status: (value: number) => ((code = value), res), json: () => res };
  const req = { route: { path: route }, url: `/api/v1/players/${SENTINEL}?token=abc`, headers: { cookie: 'session=abc' } };
  return { host: { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) } as unknown as ArgumentsHost, status: () => code };
}

describe('API error tracking against a local collector', () => {
  let collector: Awaited<ReturnType<typeof startCollector>>;

  beforeAll(async () => {
    // CI discovers GITHUB_SHA as a release; without one the SDK silently discards session envelopes.
    vi.stubEnv('SENTRY_RELEASE', 'wtt-error-tracking-regression');
    collector = await startCollector();
  });

  afterAll(async () => {
    try {
      await new Promise((resolve) => collector.server.close(resolve));
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('with no DSN nothing is initialised and no request is made', async () => {
    expect(await initApiErrorTracking({ ERROR_TRACKING_DSN: undefined, APP_ENV: 'test' })).toBe(false);
    const { host, status } = hostFor('/players/:id');
    new HttpExceptionFilter().catch(new Error(SENTINEL), host);
    expect(status()).toBe(500);
    await apiErrorReporter.flush(500);
    expect(collector.bodies).toEqual([]);
  });

  it('a 5xx reaches the collector once, scrubbed, with the route template only', async () => {
    expect(await initApiErrorTracking({ ERROR_TRACKING_DSN: collector.dsn, APP_ENV: 'test' })).toBe(true);
    const { host } = hostFor('/players/:id');
    new HttpExceptionFilter().catch(new Error(SENTINEL), host);
    expect(await apiErrorReporter.flush(5000)).toBe(true);
    const events = collector.bodies.filter((body) => body.includes('"type":"event"'));
    expect(events).toHaveLength(1);
    const body = events[0] ?? '';
    expect(body).not.toContain(SENTINEL);
    expect(body).not.toContain('token=abc');
    expect(body).not.toContain('session=abc');
    expect(body).toContain('"type":"Error"');
    expect(body).toContain('"route":"/players/:id"');
    // Errors only: no session or transaction envelope is ever sent.
    expect(collector.bodies.filter((envelope) => !envelope.includes('"type":"event"'))).toEqual([]);
  });

  it('installs no tracing integrations, starts no HTTP sessions and adds no outgoing trace headers', async () => {
    const sdk = await import('@sentry/node');
    const options = sdk.getClient()?.getOptions();
    const names = options?.integrations.map((integration) => integration.name) ?? [];
    expect(options?.release).toBe('wtt-error-tracking-regression');
    expect(names).not.toContain('ProcessSession');
    expect(options?.tracesSampleRate).toBeUndefined();
    for (const tracing of ['Postgres', 'PostgresJs', 'Redis', 'Prisma', 'Graphql', 'Mysql', 'Mongo']) expect(names).not.toContain(tracing);
    expect(names).toContain('OnUnhandledRejection');

    let seen: Record<string, string | string[] | undefined> = {};
    const target = createServer((req, res) => {
      seen = req.headers;
      res.end('ok');
    });
    await new Promise<void>((resolve) => target.listen(0, '127.0.0.1', resolve));
    try {
      await fetch(`http://127.0.0.1:${(target.address() as AddressInfo).port}/`);
    } finally {
      await new Promise((resolve) => target.close(resolve));
    }
    expect(await apiErrorReporter.flush(5000)).toBe(true);
    expect(collector.bodies.filter((envelope) => !envelope.includes('"type":"event"'))).toEqual([]);
    expect(seen['sentry-trace']).toBeUndefined();
    expect(seen.baggage).toBeUndefined();
  });

  it('a 4xx is not reported', async () => {
    const events = () => collector.bodies.filter((body) => body.includes('"type":"event"')).length;
    const before = events();
    const { host } = hostFor('/players/:id');
    new HttpExceptionFilter().catch(new BadRequestException('x'), host);
    await apiErrorReporter.flush(500);
    expect(events()).toBe(before);
  });
});
