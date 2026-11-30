import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { PUBLISH_ARTICLE_JOB, QueueName, safeErrorSummary, withTimeout } from '@kamito/shared';
import type { Queue } from 'bullmq';
import { API_ENV } from '../../common/config/app-config.module.js';
import type { ApiEnv } from '../../common/config/env-schema.js';
import { createProducerQueue, PRODUCER_ENQUEUE_TIMEOUT_MS } from '../queue/producer-queue.js';

export const ARTICLE_PUBLISHING_DELAYED = 'ARTICLE_PUBLISHING_DELAYED';

@Injectable()
export class PublishingEnqueueService implements OnModuleDestroy {
  private readonly logger = new Logger(PublishingEnqueueService.name);
  private readonly queue: Queue;

  constructor(@Inject(API_ENV) env: ApiEnv) {
    this.queue = createProducerQueue(QueueName.Publishing, env, this.logger);
  }

  async scheduleArticle(articleId: string, publishAt: Date | null): Promise<string[]> {
    if (!publishAt || publishAt <= new Date()) return [];
    const epoch = publishAt.getTime();
    return this.enqueueSafely('schedule', articleId, () => this.queue.add(PUBLISH_ARTICLE_JOB, { articleId }, {
        jobId: `art-${articleId}-${epoch}`,
        delay: Math.max(0, epoch - Date.now()),
        attempts: 5,
        backoff: { type: 'exponential', delay: 10_000 },
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 500 },
      }),
    );
  }

  async cancelArticleSchedule(articleId: string, publishAt: Date | null): Promise<string[]> {
    if (!publishAt) return [];
    return this.enqueueSafely('cancel', articleId, () => this.queue.remove(`art-${articleId}-${publishAt.getTime()}`));
  }

  /** The database is already committed; the periodic sweep recovers missing jobs and ignores stale ones. */
  private async enqueueSafely(operation: string, articleId: string, run: () => Promise<unknown>): Promise<string[]> {
    try {
      await withTimeout(run(), PRODUCER_ENQUEUE_TIMEOUT_MS);
      return [];
    } catch (error) {
      this.logger.warn({ msg: 'article publishing enqueue failed', operation, articleId, err: safeErrorSummary(error) });
      return [ARTICLE_PUBLISHING_DELAYED];
    }
  }

  async onModuleDestroy(): Promise<void> { await this.queue.close(); }
}
