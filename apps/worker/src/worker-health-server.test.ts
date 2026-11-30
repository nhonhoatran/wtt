import { EventEmitter } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createWorkerActivity } from './worker-activity.js';
import { createHealthState, startWorkerHealthServer, type WorkerHealthState } from './worker-health-server.js';

describe('worker health server', () => {
  let close: (() => void) | undefined;
  afterEach(() => close?.());

  async function start(getState: () => WorkerHealthState | Promise<WorkerHealthState>) {
    const server = await startWorkerHealthServer(0, getState);
    close = () => server.close();
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  it('serves the current state on /health and 404 elsewhere', async () => {
    let state: WorkerHealthState = { status: 'ok' };
    const base = await start(() => state);

    expect(await (await fetch(`${base}/health`)).json()).toEqual({ status: 'ok' });
    state = { status: 'degraded', detail: 'x' };
    expect(await (await fetch(`${base}/health`)).json()).toEqual({ status: 'degraded', detail: 'x' });
    expect((await fetch(`${base}/other`)).status).toBe(404);
  });

  it('answers 503 when the state is down and when the state cannot be built', async () => {
    let state: () => Promise<WorkerHealthState> = async () => ({ status: 'down', detail: 'Redis not ready' });
    const base = await start(() => state());
    const down = await fetch(`${base}/health`);
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({ status: 'down', detail: 'Redis not ready' });
    state = () => Promise.reject(new Error('boom'));
    expect((await fetch(`${base}/health`)).status).toBe(503);
  });
});

describe('createHealthState', () => {
  class FakeRedis extends EventEmitter {
    status = 'ready';
  }
  const setup = (downAfterMs = 30_000) => {
    const redis = new FakeRedis();
    let clock = 1_000;
    const activity = createWorkerActivity({ report: () => undefined, now: () => clock });
    const state = createHealthState({
      redis, activity, downAfterMs, now: () => clock,
      base: () => ({ status: 'ok' }), revalidateWaiting: async () => 4, heartbeatAt: () => 900,
    });
    return { redis, state, advance: (ms: number) => (clock += ms) };
  };

  it('reports redis, heartbeat, queues and the revalidate backlog while Redis is ready', async () => {
    const { state } = setup();
    expect(await state()).toEqual({ status: 'ok', redis: 'ready', heartbeatAt: 900, queues: {}, revalidateWaiting: 4 });
  });

  it('goes down only after Redis has been not ready for longer than the limit, and recovers on ready', async () => {
    const { redis, state, advance } = setup(30_000);
    redis.status = 'reconnecting';
    redis.emit('close');
    advance(29_000);
    expect((await state()).status).toBe('ok');
    advance(2_000);
    expect(await state()).toMatchObject({ status: 'down', detail: 'Redis not ready', redis: 'reconnecting' });
    redis.status = 'ready';
    redis.emit('ready');
    expect((await state()).status).toBe('ok');
  });

  it('keeps the boot-time degraded verdict while Redis is fine', async () => {
    const redis = new FakeRedis();
    const state = createHealthState({
      redis, activity: createWorkerActivity({ report: () => undefined }),
      base: () => ({ status: 'degraded', detail: 'eviction' }), revalidateWaiting: async () => undefined, heartbeatAt: () => undefined,
    });
    expect(await state()).toMatchObject({ status: 'degraded', detail: 'eviction' });
  });
});
