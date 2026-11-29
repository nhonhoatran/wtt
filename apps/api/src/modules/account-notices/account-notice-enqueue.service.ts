import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import {
  ACCOUNT_NOTICE_JOB,
  accountNoticeJobOptions,
  PUBLIC_MAIL_ENQUEUE_TIMEOUT_MS,
  PUBLIC_MAIL_QUEUE,
  safeErrorSummary,
  withTimeout,
  type AccountNoticeJob,
  type AccountNoticeKind,
} from '@kamito/shared';
import { Queue } from 'bullmq';
import { API_ENV } from '../../common/config/app-config.module.js';
import type { ApiEnv } from '../../common/config/env-schema.js';

export const ACCOUNT_NOTICE_DELAYED = 'ACCOUNT_NOTICE_DELAYED';

/** Queues the id-only "your request was decided" mail job after the decision is committed. */
@Injectable()
export class AccountNoticeEnqueueService implements OnModuleDestroy {
  private readonly logger = new Logger(AccountNoticeEnqueueService.name);
  private readonly queue: Queue<AccountNoticeJob>;

  constructor(@Inject(API_ENV) env: ApiEnv) {
    this.queue = new Queue<AccountNoticeJob>(PUBLIC_MAIL_QUEUE, { connection: { url: env.REDIS_URL, enableOfflineQueue: false, maxRetriesPerRequest: 1 }, prefix: env.QUEUE_PREFIX });
    this.queue.on('error', (error) => this.logger.warn({ msg: 'account notice queue error', err: safeErrorSummary(error) }));
  }

  /**
   * Never throws: the decision is already committed, so a queue outage becomes a warning the admin sees.
   * Returns `[]` when queued or `['ACCOUNT_NOTICE_DELAYED']` when it was not.
   */
  async enqueue(kind: AccountNoticeKind, id: string): Promise<string[]> {
    try {
      await withTimeout(this.queue.add(ACCOUNT_NOTICE_JOB, { kind, id }, accountNoticeJobOptions(kind, id)), PUBLIC_MAIL_ENQUEUE_TIMEOUT_MS);
      return [];
    } catch (error) {
      this.logger.error({ msg: 'account notice not queued', kind, id, err: safeErrorSummary(error) });
      return [ACCOUNT_NOTICE_DELAYED];
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }
}
