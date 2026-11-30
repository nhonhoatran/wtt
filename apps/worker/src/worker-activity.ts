import { UnrecoverableError } from 'bullmq';

export interface ActivityJob {
  name?: string;
  attemptsMade: number;
  opts?: { attempts?: number };
}

/** The slice of a BullMQ `Worker` this module needs; tests pass an EventEmitter with a name. */
export interface WorkerEventSource {
  name: string;
  on(event: 'completed', listener: (job: ActivityJob) => void): unknown;
  on(event: 'failed', listener: (job: ActivityJob | undefined, error: Error) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
}

export interface QueueActivity {
  lastCompletedAt?: number;
  lastFailedAt?: number;
}

export interface WorkerActivity {
  watch(worker: WorkerEventSource): void;
  snapshot(): Record<string, QueueActivity>;
}

export interface ActivityOptions {
  report: (error: unknown, tags: Record<string, string>) => void;
  now?: () => number;
  /** Minimum gap between two `error` events reported for the same queue (connection errors repeat). */
  errorReportGapMs?: number;
}

const DEFAULT_ERROR_GAP_MS = 60_000;

/** A failure that will not be retried: attempts used up, or the processor said so. */
export function isFinalFailure(job: ActivityJob | undefined, error: unknown): boolean {
  if (!job) return false;
  return error instanceof UnrecoverableError || job.attemptsMade >= (job.opts?.attempts ?? 1);
}

/** Records last completed/failed time per queue and reports final job failures and worker errors once. */
export function createWorkerActivity({ report, now = Date.now, errorReportGapMs = DEFAULT_ERROR_GAP_MS }: ActivityOptions): WorkerActivity {
  const queues = new Map<string, QueueActivity>();
  const lastErrorReport = new Map<string, number>();
  const entry = (name: string): QueueActivity => {
    const existing = queues.get(name);
    if (existing) return existing;
    const created: QueueActivity = {};
    queues.set(name, created);
    return created;
  };
  return {
    watch(worker) {
      const queue = worker.name;
      entry(queue);
      worker.on('completed', () => {
        entry(queue).lastCompletedAt = now();
      });
      worker.on('failed', (job, error) => {
        entry(queue).lastFailedAt = now();
        if (isFinalFailure(job, error)) report(error, { queue, ...(job?.name && { job: job.name }) });
      });
      worker.on('error', (error) => {
        const last = lastErrorReport.get(queue);
        if (last !== undefined && now() - last < errorReportGapMs) return;
        lastErrorReport.set(queue, now());
        report(error, { queue });
      });
    },
    snapshot: () => Object.fromEntries(queues),
  };
}
