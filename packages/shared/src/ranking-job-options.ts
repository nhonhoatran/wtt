import { RANKING_RECOMPUTE_JOB, RANKING_SNAPSHOT_JOB } from './queue-names.js';

const BACKOFF_MS = 5_000;
const COMPLETED_KEPT = 100;
const FAILED_KEPT = 200;

export interface RankingJobSpec<TData> {
  name: string;
  data: TData;
  opts: {
    jobId: string;
    attempts: number;
    backoff: { type: 'exponential'; delay: number };
    removeOnComplete: { count: number };
    removeOnFail: { count: number };
    /** Recompute only: BullMQ coalesces per sub-event (see `rankingRecomputeJob`). */
    deduplication?: { id: string; keepLastIfActive: true };
  };
}

function spec<TData>(name: string, data: TData, jobId: string, attempts: number): RankingJobSpec<TData> {
  return {
    name,
    data,
    opts: {
      jobId,
      attempts,
      backoff: { type: 'exponential', delay: BACKOFF_MS },
      removeOnComplete: { count: COMPLETED_KEPT },
      removeOnFail: { count: FAILED_KEPT },
    },
  };
}

/**
 * The job id stays unique per enqueue, but BullMQ deduplicates per sub-event with `keepLastIfActive`: an enqueue
 * while a job waits is dropped (the waiting job reads the DB when it runs); one while a run is active becomes
 * exactly one follow-up run, so a change committed mid-run is still recomputed. The processor serialises runs.
 */
export const rankingRecomputeJob = (subEventId: string): RankingJobSpec<{ subEventId: string }> => {
  const job = spec(RANKING_RECOMPUTE_JOB, { subEventId }, `rank-se-${subEventId}-${globalThis.crypto.randomUUID()}`, 5);
  job.opts.deduplication = { id: `rank-se-${subEventId}`, keepLastIfActive: true };
  return job;
};

export const rankingSnapshotJob = (listId: string, asOf: string): RankingJobSpec<{ listId: string; asOf: string }> =>
  spec(RANKING_SNAPSHOT_JOB, { listId, asOf }, `rank-snap-${globalThis.crypto.randomUUID()}`, 3);
