import { createServer, type Server } from 'node:http';
import type { QueueActivity, WorkerActivity } from './worker-activity.js';

export interface WorkerHealthState {
  status: 'ok' | 'degraded' | 'down';
  detail?: string;
  redis?: string;
  heartbeatAt?: number;
  queues?: Record<string, QueueActivity>;
  revalidateWaiting?: number;
}

/** Internal-only endpoint for the container healthcheck and the uptime monitor; no public port is published. */
export function startWorkerHealthServer(port: number, getState: () => WorkerHealthState | Promise<WorkerHealthState>): Promise<Server> {
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || req.url !== '/health') {
      res.writeHead(404).end();
      return;
    }
    Promise.resolve()
      .then(getState)
      .then((state) => res.writeHead(state.status === 'down' ? 503 : 200, { 'content-type': 'application/json' }).end(JSON.stringify(state)))
      .catch(() => res.writeHead(503, { 'content-type': 'application/json' }).end(JSON.stringify({ status: 'down', detail: 'health state unavailable' })));
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => resolve(server));
  });
}

export interface HealthRedis {
  status: string;
  on(event: 'ready' | 'close', listener: () => void): unknown;
}

export interface HealthStateSources {
  redis: HealthRedis;
  activity: WorkerActivity;
  /** Boot-time verdict (eviction policy); `down` is only ever derived here, from Redis. */
  base: () => Pick<WorkerHealthState, 'status' | 'detail'>;
  revalidateWaiting: () => Promise<number | undefined>;
  heartbeatAt: () => number | undefined;
  downAfterMs?: number;
  now?: () => number;
}

/** Builds the `/health` payload: `down` once Redis has not been ready for longer than `downAfterMs`. */
export function createHealthState({ redis, activity, base, revalidateWaiting, heartbeatAt, downAfterMs = 30_000, now = Date.now }: HealthStateSources) {
  let notReadySince: number | undefined = redis.status === 'ready' ? undefined : now();
  redis.on('ready', () => {
    notReadySince = undefined;
  });
  redis.on('close', () => {
    notReadySince ??= now();
  });
  return async (): Promise<WorkerHealthState> => {
    const down = notReadySince !== undefined && now() - notReadySince > downAfterMs;
    const verdict: Pick<WorkerHealthState, 'status' | 'detail'> = down ? { status: 'down', detail: 'Redis not ready' } : base();
    return {
      ...verdict,
      redis: redis.status,
      heartbeatAt: heartbeatAt(),
      queues: activity.snapshot(),
      revalidateWaiting: down ? undefined : await revalidateWaiting().catch(() => undefined),
    };
  };
}
