import { createServer, type Server, type Socket } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BULL_BOARD_PATH } from '../src/modules/queue/bull-board-mount.js';
import { AuthTestKit } from './support/auth-test-kit.js';

const QUEUES_API = `${BULL_BOARD_PATH}/api/queues`;
const ANSWER_WITHIN_MS = 3_000;

/** Local TCP pass-through to the real Redis that this spec can cut, so the shared server is never stopped. */
async function startProxy(target: URL): Promise<{ server: Server; sockets: Set<Socket>; port: number }> {
  const sockets = new Set<Socket>();
  const server = createServer((client) => {
    const upstream = new (client.constructor as typeof Socket)();
    sockets.add(client).add(upstream);
    upstream.connect(Number(target.port || 6379), target.hostname);
    client.pipe(upstream).pipe(client);
    for (const s of [client, upstream]) s.on('error', () => s.destroy()).on('close', () => sockets.delete(s));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, sockets, port: (server.address() as { port: number }).port };
}

describe('bull-board when Redis drops after boot (real Postgres, Redis behind a cuttable proxy)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let proxy: Awaited<ReturnType<typeof startProxy>>;
  const savedRedisUrl = process.env.REDIS_URL;

  beforeAll(async () => {
    const target = new URL(savedRedisUrl ?? '');
    proxy = await startProxy(target);
    const viaProxy = new URL(target);
    viaProxy.hostname = '127.0.0.1';
    viaProxy.port = String(proxy.port);
    process.env.REDIS_URL = viaProxy.toString();
    try {
      kit = await AuthTestKit.start();
    } finally {
      process.env.REDIS_URL = savedRedisUrl;
    }
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
  }, 30_000);

  afterAll(async () => {
    proxy?.server.close();
    for (const socket of proxy?.sockets ?? []) socket.destroy();
    await kit?.close();
  });

  it('answers 200 while Redis is reachable, then 503 QUEUES_UNAVAILABLE within 3 s once the connection is cut', async () => {
    await kit.get(QUEUES_API, cookie).expect(200);
    proxy.server.close();
    for (const socket of proxy.sockets) socket.destroy();
    const started = Date.now();
    const res = await kit.get(QUEUES_API, cookie).expect(503);
    expect(Date.now() - started).toBeLessThan(ANSWER_WITHIN_MS);
    expect(res.body).toEqual({ error: { code: 'QUEUES_UNAVAILABLE', message: 'QUEUES_UNAVAILABLE' } });
  });
});
