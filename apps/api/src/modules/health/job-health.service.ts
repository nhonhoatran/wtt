import { Inject, Injectable } from '@nestjs/common';
import { parseWorkerHeartbeat, QueueName, withTimeout, workerHeartbeatKey } from '@kamito/shared';
import type { Redis } from 'ioredis';
import { API_ENV } from '../../common/config/app-config.module.js';
import type { ApiEnv } from '../../common/config/env-schema.js';
import { REDIS_CONNECTION } from '../queue/redis-connection.provider.js';
import { BullBoardQueues } from '../queue/bull-board-mount.js';

export type JobAlertReason = 'WORKER_STALE' | 'FAILED_JOBS' | 'REVALIDATE_BACKLOG';

export interface WorkerBeat {
  status: 'up' | 'stale';
  /** Epoch ms of the last beat, null when the key is absent or unreadable. */
  lastBeatAt: number | null;
}

export interface QueueCounts {
  name: string;
  failed: number;
  waiting: number;
  /** Failed jobs that finished inside the alert window (counted from the failed set by finish time). */
  failedInWindow: number;
}

export interface JobHealthSnapshot {
  worker: WorkerBeat;
  queues: QueueCounts[];
}

const READ_TIMEOUT_MS = 2_000;
const CACHE_MS = 5_000;

/** Counts and heartbeat only: never job data, ids or error text. */
@Injectable()
export class JobHealthService {
  private cached: { at: number; value: Promise<JobHealthSnapshot> } | undefined;

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(REDIS_CONNECTION) private readonly redis: Redis,
    private readonly queues: BullBoardQueues,
  ) {}

  /** Latest heartbeat; an unreadable Redis counts as a stale worker. */
  async workerBeat(): Promise<WorkerBeat> {
    try {
      const raw = await withTimeout(this.redis.get(workerHeartbeatKey(this.env.QUEUE_PREFIX)), READ_TIMEOUT_MS);
      const beat = parseWorkerHeartbeat(raw);
      const fresh = beat !== undefined && Date.now() - beat.at <= this.env.WORKER_HEARTBEAT_STALE_SECONDS * 1000;
      return { status: fresh ? 'up' : 'stale', lastBeatAt: beat?.at ?? null };
    } catch {
      return { status: 'stale', lastBeatAt: null };
    }
  }

  /** Per-queue counts and the worker beat, cached for a few seconds so a monitor poll cannot load Redis. */
  snapshot(): Promise<JobHealthSnapshot> {
    const now = Date.now();
    if (this.cached && now - this.cached.at < CACHE_MS) return this.cached.value;
    const value = this.read();
    this.cached = { at: now, value };
    // A failed read must not stay cached for the whole window.
    value.catch(() => {
      if (this.cached?.value === value) this.cached = undefined;
    });
    return value;
  }

  clearCache(): void {
    this.cached = undefined;
  }

  async alertReasons(): Promise<JobAlertReason[]> {
    const { worker, queues } = await this.snapshot();
    const reasons: JobAlertReason[] = [];
    if (worker.status === 'stale') reasons.push('WORKER_STALE');
    if (queues.reduce((sum, queue) => sum + queue.failedInWindow, 0) >= this.env.JOB_ALERT_FAILED_THRESHOLD) reasons.push('FAILED_JOBS');
    const revalidate = queues.find((queue) => queue.name === QueueName.Revalidate);
    if (revalidate && revalidate.waiting >= this.env.JOB_ALERT_REVALIDATE_BACKLOG) reasons.push('REVALIDATE_BACKLOG');
    return reasons;
  }

  private async read(): Promise<JobHealthSnapshot> {
    const since = Date.now() - this.env.JOB_ALERT_WINDOW_MINUTES * 60_000;
    const [worker, queues] = await Promise.all([
      this.workerBeat(),
      Promise.all(
        this.queues.queues.map(async (queue): Promise<QueueCounts> => {
          // BullMQ scores the failed set by finish time: one range count, no job payload loaded.
          const [counts, failedInWindow] = await withTimeout(
            Promise.all([queue.getJobCounts('failed', 'waiting'), this.redis.zcount(queue.toKey('failed'), since, '+inf')]),
            READ_TIMEOUT_MS,
          );
          return { name: queue.name, failed: counts.failed ?? 0, waiting: counts.waiting ?? 0, failedInWindow };
        }),
      ),
    ]);
    return { worker, queues };
  }
}
