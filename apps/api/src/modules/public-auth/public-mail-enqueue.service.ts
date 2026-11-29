import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { PUBLIC_MAIL_ENQUEUE_TIMEOUT_MS, PUBLIC_MAIL_QUEUE, PUBLIC_MAIL_SEND_JOB, publicMailJobOptions, safeErrorSummary, withTimeout, type PublicMailJob } from '@kamito/shared';
import { Queue } from 'bullmq';
import { API_ENV } from '../../common/config/app-config.module.js';
import type { ApiEnv } from '../../common/config/env-schema.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PublicAuthRateLimiter } from './public-auth-rate-limiter.service.js';
import { DEFAULT_PUBLIC_LOCALE, publicAuthRequestContext } from './public-auth-request-context.js';

export type PublicMailKind = 'VERIFY_EMAIL' | 'RESET_PASSWORD';

const EXPIRES_SECONDS: Record<PublicMailKind, number> = { VERIFY_EMAIL: 86_400, RESET_PASSWORD: 3_600 };

/** Writes the token to the outbox table and queues an id-only job; the worker sends the mail. */
@Injectable()
export class PublicMailEnqueueService implements OnModuleDestroy {
  private readonly logger = new Logger(PublicMailEnqueueService.name);
  private readonly queue: Queue<PublicMailJob>;

  constructor(
    @Inject(API_ENV) env: ApiEnv,
    private readonly prisma: PrismaService,
    private readonly limiter: PublicAuthRateLimiter,
  ) {
    this.queue = new Queue<PublicMailJob>(PUBLIC_MAIL_QUEUE, { connection: { url: env.REDIS_URL, enableOfflineQueue: false, maxRetriesPerRequest: 1 }, prefix: env.QUEUE_PREFIX });
    this.queue.on('error', (error) => this.logger.warn({ msg: 'public mail queue error', err: safeErrorSummary(error) }));
  }

  /**
   * Fire-and-forget so a request answers in the same time whether or not a mail is sent.
   * Runs inside the request's AsyncLocalStorage scope, so the locale is read synchronously here.
   */
  enqueue(kind: PublicMailKind, user: { id: string; email: string }, token: string): void {
    const locale = publicAuthRequestContext.getStore()?.locale ?? DEFAULT_PUBLIC_LOCALE;
    this.run(kind, user, token, locale).catch((error: unknown) => this.logger.error({ msg: 'public mail enqueue failed', kind, err: safeErrorSummary(error) }));
  }

  private async run(kind: PublicMailKind, user: { id: string; email: string }, token: string, locale: string): Promise<void> {
    if (!(await this.limiter.allowMailTo(user.email))) return;
    const row = await this.prisma.publicAuthMail.create({
      data: { kind, userId: user.id, locale, token, expiresAt: new Date(Date.now() + EXPIRES_SECONDS[kind] * 1000) },
      select: { id: true },
    });
    try {
      await withTimeout(this.queue.add(PUBLIC_MAIL_SEND_JOB, { mailId: row.id }, publicMailJobOptions(row.id)), PUBLIC_MAIL_ENQUEUE_TIMEOUT_MS);
    } catch (error) {
      await this.prisma.publicAuthMail.deleteMany({ where: { id: row.id } });
      this.logger.error({ msg: 'public mail job not queued', mailId: row.id, kind, err: safeErrorSummary(error) });
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }
}
