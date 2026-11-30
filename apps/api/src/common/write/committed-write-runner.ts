import { Injectable, Logger } from '@nestjs/common';
import { safeErrorSummary } from '@kamito/shared';
import type { Prisma } from '@kamito/db';
import { PrismaService } from '../../modules/prisma/prisma.service.js';
import { markRankingDirty } from '../../modules/ranking-jobs/ranking-dirty-marker.js';
import { RANKING_RECOMPUTE_DELAYED, RankingEnqueueService } from '../../modules/ranking-jobs/ranking-enqueue.service.js';
import { PUBLIC_REFRESH_DELAYED, RevalidationEnqueueService } from '../../modules/revalidation/revalidation-enqueue.service.js';

type Tx = Prisma.TransactionClient;

export interface CommittedWork<T, E extends object = object> {
  /** Response payload, built from the transaction client so no read happens after commit. */
  data: T;
  /** Public cache tags to invalidate after commit; a function runs after commit and may read the database. */
  tags?: string[] | (() => string[] | Promise<string[]>);
  /** Sub-events to flag dirty in the same commit and enqueue for recompute afterwards. */
  rankingSubEventIds?: string[];
  /** Warnings known inside the transaction; they come before post-commit ones. */
  warnings?: string[];
  /** Extra response fields next to `data`. */
  extra?: E;
}

export interface CommittedWriteOptions {
  timeout?: number;
  maxWait?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
}

/** One write path: the transaction does the work, builds the view and marks ranking dirty; a tail that never throws then queues the refresh. */
@Injectable()
export class CommittedWriteRunner {
  private readonly logger = new Logger(CommittedWriteRunner.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly revalidation: RevalidationEnqueueService,
    private readonly ranking: RankingEnqueueService,
  ) {}

  async run<T, E extends object = object>(work: (tx: Tx) => Promise<CommittedWork<T, E>>, options: CommittedWriteOptions = {}): Promise<{ data: T; warnings?: string[] } & E> {
    const done = await this.prisma.$transaction(async (tx) => {
      const result = await work(tx);
      const rankingSubEventIds = result.rankingSubEventIds?.length ? await markRankingDirty(tx, result.rankingSubEventIds) : [];
      return { ...result, rankingSubEventIds };
    }, options);
    const warnings = [...(done.warnings ?? []), ...(await this.afterCommit(done.tags, done.rankingSubEventIds))];
    return { data: done.data, ...done.extra, ...(warnings.length > 0 && { warnings }) } as { data: T; warnings?: string[] } & E;
  }

  /** The write is committed: nothing here may turn into an error response, and one tail failing never skips the other. */
  private async afterCommit(tags: CommittedWork<unknown>['tags'], rankingSubEventIds: string[]): Promise<string[]> {
    const refresh = await this.guarded(PUBLIC_REFRESH_DELAYED, async () => (tags === undefined ? [] : this.revalidation.enqueue(typeof tags === 'function' ? tags : () => tags)));
    const recompute = await this.guarded(RANKING_RECOMPUTE_DELAYED, () => this.ranking.enqueueRecompute(rankingSubEventIds));
    return [...refresh, ...recompute];
  }

  private async guarded(warning: string, tail: () => Promise<string[]>): Promise<string[]> {
    try {
      return await tail();
    } catch (error) {
      this.logger.error({ msg: 'post-commit tail failed', warning, err: safeErrorSummary(error) });
      return [warning];
    }
  }
}
