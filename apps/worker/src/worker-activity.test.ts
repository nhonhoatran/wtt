import { EventEmitter } from 'node:events';
import { UnrecoverableError } from 'bullmq';
import { describe, expect, it } from 'vitest';
import { createWorkerActivity, type ActivityJob, type WorkerEventSource } from './worker-activity.js';

/** Event-source double: a named emitter, like a BullMQ Worker. */
class FakeWorker extends EventEmitter {
  constructor(readonly name: string) {
    super();
  }
}
const asSource = (worker: FakeWorker) => worker as unknown as WorkerEventSource;
const job = (attemptsMade: number, attempts?: number): ActivityJob => ({ name: 'process-image', attemptsMade, opts: attempts ? { attempts } : {} });

function setup(errorReportGapMs = 60_000) {
  const reports: { error: unknown; tags: Record<string, string> }[] = [];
  let clock = 1_000;
  const activity = createWorkerActivity({ report: (error, tags) => reports.push({ error, tags }), now: () => clock, errorReportGapMs });
  const worker = new FakeWorker('media');
  activity.watch(asSource(worker));
  return { activity, worker, reports, advance: (ms: number) => (clock += ms) };
}

describe('worker activity', () => {
  it('stamps the last completed and failed time per queue', () => {
    const { activity, worker, advance } = setup();
    expect(activity.snapshot()).toEqual({ media: {} });
    worker.emit('completed', job(1));
    advance(500);
    worker.emit('failed', job(1, 3), new Error('x'));
    expect(activity.snapshot()).toEqual({ media: { lastCompletedAt: 1_000, lastFailedAt: 1_500 } });
  });

  it('reports a final failure once and a retried attempt not at all', () => {
    const { worker, reports } = setup();
    worker.emit('failed', job(1, 3), new Error('retrying'));
    worker.emit('failed', job(2, 3), new Error('retrying'));
    expect(reports).toEqual([]);
    const last = new Error('gave up');
    worker.emit('failed', job(3, 3), last);
    expect(reports).toEqual([{ error: last, tags: { queue: 'media', job: 'process-image' } }]);
  });

  it('treats a job without attempts as final and an UnrecoverableError as final on the first attempt', () => {
    const { worker, reports } = setup();
    worker.emit('failed', job(1), new Error('single attempt'));
    worker.emit('failed', job(1, 5), new UnrecoverableError('permanent'));
    expect(reports).toHaveLength(2);
  });

  it('ignores a failure event that carries no job', () => {
    const { worker, reports, activity } = setup();
    worker.emit('failed', undefined, new Error('stalled'));
    expect(reports).toEqual([]);
    expect(activity.snapshot().media?.lastFailedAt).toBe(1_000);
  });

  it('reports worker errors but not more than once per gap per queue', () => {
    const { worker, reports, advance } = setup(60_000);
    worker.emit('error', new Error('redis down'));
    advance(10_000);
    worker.emit('error', new Error('redis down'));
    expect(reports).toHaveLength(1);
    advance(60_000);
    worker.emit('error', new Error('redis down'));
    expect(reports).toHaveLength(2);
    expect(reports[0]?.tags).toEqual({ queue: 'media' });
  });
});
