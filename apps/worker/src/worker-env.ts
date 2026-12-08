import { appEnvSchema, csvList, dbPoolEnvShape, isQueuePrefixValid, parseEnv, requiredString, secretString, WORKER_DB_POOL_DEFAULTS } from '@kamito/shared';
import { parseVariantWidths, refineStorageEnv, storageEnvShape } from '@kamito/shared/media';
import { playerIdentityEnvShape, refinePlayerIdentityEnv } from '@kamito/shared/player-identity-crypto';
import { z } from 'zod';

const positiveInt = z.coerce.number().int().positive();

export const workerEnvSchema = z
  .object({
    APP_ENV: appEnvSchema,
    TZ: requiredString,
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    DATABASE_URL: requiredString,
    ...dbPoolEnvShape(WORKER_DB_POOL_DEFAULTS),
    REDIS_URL: requiredString,
    QUEUE_PREFIX: requiredString,
    REDIS_EVICTION_CHECK_OVERRIDE: z.string().optional(),
    WORKER_HEALTH_PORT: z.coerce.number().int().positive().default(3010),
    // Unset = error tracking off (no SDK init, no network call).
    ERROR_TRACKING_DSN: z.string().url().optional(),
    WORKER_HEARTBEAT_INTERVAL_SECONDS: positiveInt.default(10),
    WORKER_SHUTDOWN_DEADLINE_MS: positiveInt.default(20_000),
    // Same variable as the API: the beat key must outlive the stale threshold so the API's own check decides.
    WORKER_HEARTBEAT_STALE_SECONDS: positiveInt.default(60),
    ...storageEnvShape,
    UPLOAD_MAX_IMAGE_BYTES: positiveInt,
    UPLOAD_ALLOWED_IMAGE_TYPES: csvList,
    MEDIA_IMAGE_VARIANT_WIDTHS: csvList,
    MEDIA_WORKER_CONCURRENCY: positiveInt.default(2),
    MEDIA_CLEANUP_INTERVAL_MINUTES: positiveInt.default(15),
    IMPORT_MAX_FILE_BYTES: positiveInt,
    IMPORT_MAX_UNZIPPED_BYTES: positiveInt,
    IMPORT_MAX_ROWS: positiveInt,
    IMPORT_WORKER_CONCURRENCY: positiveInt.default(1),
    IMPORT_CLEANUP_INTERVAL_MINUTES: positiveInt.default(60),
    RANKING_WORKER_CONCURRENCY: positiveInt.default(1),
    RANKING_DIRTY_SWEEP_INTERVAL_MINUTES: positiveInt.default(10),
    CLIENT_INTERNAL_URL: z.string().url(),
    REVALIDATE_SECRET: secretString,
    REVALIDATE_TIMEOUT_MS: positiveInt.default(5_000),
    REVALIDATE_WORKER_CONCURRENCY: positiveInt.default(2),
    PUBLIC_SITE_URL: z.string().url(),
    SMTP_HOST: requiredString,
    SMTP_PORT: positiveInt,
    SMTP_SECURE: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    MAIL_FROM: requiredString,
    PUBLIC_MAIL_WORKER_CONCURRENCY: positiveInt.default(2),
    // Optional: both unset = national-ID (CCCD) feature inert.
    ...playerIdentityEnvShape,
  })
  .superRefine((env, ctx) => {
    if (!isQueuePrefixValid(env.QUEUE_PREFIX, env.APP_ENV)) {
      ctx.addIssue({ code: 'custom', path: ['QUEUE_PREFIX'], message: 'must be "kamito-tt:<APP_ENV>"' });
    }
    refineStorageEnv(env, ctx);
    refinePlayerIdentityEnv(env, ctx);
    if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASSWORD)) {
      ctx.addIssue({ code: 'custom', path: ['SMTP_PASSWORD'], message: 'SMTP_USER and SMTP_PASSWORD must be set together' });
    }
    try {
      parseVariantWidths(env.MEDIA_IMAGE_VARIANT_WIDTHS);
    } catch (error) {
      ctx.addIssue({ code: 'custom', path: ['MEDIA_IMAGE_VARIANT_WIDTHS'], message: (error as Error).message });
    }
  });

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export const loadWorkerEnv = (source: NodeJS.ProcessEnv = process.env): WorkerEnv => parseEnv(workerEnvSchema, source);
