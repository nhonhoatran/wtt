import { workerHeartbeatKey, type WorkerHeartbeat } from '@kamito/shared';

export interface HeartbeatRedis {
  status: string;
  set(key: string, value: string, mode: 'PX', ttlMs: number): Promise<unknown>;
}

export interface HeartbeatOptions {
  redis: HeartbeatRedis;
  queuePrefix: string;
  intervalMs: number;
  /** Key lifetime; at least the API stale threshold, so a slow-but-alive worker is not reported gone early. */
  ttlMs: number;
  onError: (error: unknown) => void;
  now?: () => number;
}

export interface RunningHeartbeat {
  stop: () => void;
  /** Epoch ms of the last beat that Redis accepted. */
  lastBeatAt: () => number | undefined;
}

/** Writes the beat now and every interval; the key expires `ttlMs` after the last one. */
export function startWorkerHeartbeat({ redis, queuePrefix, intervalMs, ttlMs, onError, now = Date.now }: HeartbeatOptions): RunningHeartbeat {
  const key = workerHeartbeatKey(queuePrefix);
  const startedAt = now();
  let lastBeatAt: number | undefined;
  const beat = () => {
    // While Redis is away the key is left to expire: that is the signal the API alerts on.
    if (redis.status !== 'ready') return;
    const at = now();
    const value: WorkerHeartbeat = { at, startedAt, redis: redis.status };
    redis
      .set(key, JSON.stringify(value), 'PX', ttlMs)
      .then(() => {
        lastBeatAt = at;
      })
      .catch(onError);
  };
  beat();
  const timer = setInterval(beat, intervalMs);
  timer.unref();
  return { stop: () => clearInterval(timer), lastBeatAt: () => lastBeatAt };
}
