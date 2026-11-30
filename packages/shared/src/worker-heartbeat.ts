/** Redis key the worker refreshes while alive; the API reads it to tell "worker gone" from "queue idle". */
export const workerHeartbeatKey = (prefix: string): string => `${prefix}:worker-heartbeat`;

export interface WorkerHeartbeat {
  /** Epoch ms of the last refresh. */
  at: number;
  /** Epoch ms the worker process started. */
  startedAt: number;
  /** ioredis status of the worker's own connection when it wrote the beat. */
  redis: string;
}

/** Parses a stored beat; anything malformed counts as "no beat". */
export function parseWorkerHeartbeat(raw: string | null): WorkerHeartbeat | undefined {
  if (!raw) return undefined;
  try {
    const value = JSON.parse(raw) as Partial<WorkerHeartbeat>;
    if (typeof value.at !== 'number' || typeof value.startedAt !== 'number') return undefined;
    return { at: value.at, startedAt: value.startedAt, redis: typeof value.redis === 'string' ? value.redis : 'unknown' };
  } catch {
    return undefined;
  }
}
