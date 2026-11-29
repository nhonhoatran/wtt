import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiEnv } from '../../common/config/env-schema.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { createPublicAuth } from './public-auth-instance.js';
import type { PublicAuthRateLimiter } from './public-auth-rate-limiter.service.js';
import { PublicMailEnqueueService } from './public-mail-enqueue.service.js';

const PERSON = 'person@example.test';
const TOKEN = 'secret-one-time-token-value';

describe('public auth log privacy', () => {
  afterEach(() => vi.restoreAllMocks());

  it('scrubs interpolated library messages and raw errors through the installed logger hook', async () => {
    const errorLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const warnLog = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const auth = createPublicAuth({}, { PUBLIC_SITE_URL: 'https://public.example.test', PUBLIC_AUTH_SECRET: 'test-secret-with-at-least-thirty-two-characters' }, { enqueue: () => undefined });
    const context = await auth.$context;
    context.logger.error(`Invalid origin: https://${PERSON}/private?token=${TOKEN}`, Object.assign(new Error(`password=private-password ${PERSON}`), { code: 'P2002' }));
    context.logger.warn(`Sign-up attempt for existing email: ${PERSON}`);
    expect(errorLog).toHaveBeenCalledWith({ msg: 'public auth library event', level: 'error', err: { type: 'Error', code: 'P2002' } });
    expect(warnLog).toHaveBeenCalledWith({ msg: 'public auth library event', level: 'warn', err: { type: 'UnknownError' } });
    const output = JSON.stringify([errorLog.mock.calls, warnLog.mock.calls]);
    for (const value of [PERSON, '/private', 'token', TOKEN, 'private-password', 'stack']) expect(output).not.toContain(value);
  });

  it('logs only mailId and kind when the mail job cannot be queued, and removes the outbox row', async () => {
    const errorLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const deleted: unknown[] = [];
    const prisma = {
      publicAuthMail: {
        create: async () => ({ id: 'mail-id-1' }),
        deleteMany: async (args: unknown) => { deleted.push(args); },
      },
    } as unknown as PrismaService;
    const limiter = { allowMailTo: async () => true } as unknown as PublicAuthRateLimiter;
    // Port 1 is never listening: the enqueue must fail fast and the failure log must stay free of private data.
    const service = new PublicMailEnqueueService({ REDIS_URL: 'redis://127.0.0.1:1', QUEUE_PREFIX: 'kamito-tt:test:log-privacy' } as ApiEnv, prisma, limiter);
    try {
      service.enqueue('VERIFY_EMAIL', { id: 'user-1', email: PERSON }, TOKEN);
      await vi.waitFor(() => expect(deleted).toHaveLength(1), { timeout: 8_000 });
      await vi.waitFor(() => expect(errorLog).toHaveBeenCalled());
      const entry = errorLog.mock.calls.map(([value]) => value).find((value) => (value as { mailId?: string }).mailId);
      expect(entry).toMatchObject({ msg: 'public mail job not queued', mailId: 'mail-id-1', kind: 'VERIFY_EMAIL' });
      const output = JSON.stringify(errorLog.mock.calls);
      for (const value of [PERSON, TOKEN, 'user-1', '127.0.0.1']) expect(output).not.toContain(value);
      expect(deleted[0]).toEqual({ where: { id: 'mail-id-1' } });
    } finally {
      await service.onModuleDestroy().catch(() => undefined);
    }
  }, 20_000);
});
