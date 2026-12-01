import { z } from 'zod';

/** Pool and session-timeout settings for one Prisma client; 0 on a timeout means "do not send the parameter". */
export interface DbPoolSettings {
  max: number;
  connectTimeoutMs: number;
  idleTimeoutMs: number;
  lockTimeoutMs: number;
  idleInTxTimeoutMs: number;
  statementTimeoutMs: number;
  applicationName?: string;
}

export type DbPoolDefaults = Omit<DbPoolSettings, 'applicationName'>;

/** API: fail fast instead of queueing forever; lock waits and abandoned transactions are bounded. */
export const API_DB_POOL_DEFAULTS: DbPoolDefaults = {
  max: 10,
  connectTimeoutMs: 2_000,
  idleTimeoutMs: 10_000,
  lockTimeoutMs: 10_000,
  idleInTxTimeoutMs: 60_000,
  // Measured in the P16 k6 run: API p99 < 1.5 s and no request > 5 s, so a 15 s cap only stops runaway queries. API_DB_STATEMENT_TIMEOUT_MS=0 turns it off.
  statementTimeoutMs: 15_000,
};

/** Worker: one shared client sized for the DB-using concurrency (2+1+1+2+2); jobs carry their own tx bounds. */
export const WORKER_DB_POOL_DEFAULTS: DbPoolDefaults = {
  max: 8,
  connectTimeoutMs: 120_000,
  idleTimeoutMs: 10_000,
  lockTimeoutMs: 0,
  idleInTxTimeoutMs: 0,
  statementTimeoutMs: 0,
};

const timeoutMs = (fallback: number) => z.coerce.number().int().min(0).default(fallback);

export const dbPoolEnvShape = (defaults: DbPoolDefaults) => ({
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(defaults.max),
  DB_POOL_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(100).default(defaults.connectTimeoutMs),
  DB_POOL_IDLE_TIMEOUT_MS: timeoutMs(defaults.idleTimeoutMs),
  DB_LOCK_TIMEOUT_MS: timeoutMs(defaults.lockTimeoutMs),
  DB_IDLE_IN_TX_TIMEOUT_MS: timeoutMs(defaults.idleInTxTimeoutMs),
  DB_STATEMENT_TIMEOUT_MS: timeoutMs(defaults.statementTimeoutMs),
});

export type DbPoolEnv = z.infer<z.ZodObject<ReturnType<typeof dbPoolEnvShape>>>;

export const dbPoolSettings = (env: DbPoolEnv, applicationName: string): DbPoolSettings => ({
  max: env.DB_POOL_MAX,
  connectTimeoutMs: env.DB_POOL_CONNECT_TIMEOUT_MS,
  idleTimeoutMs: env.DB_POOL_IDLE_TIMEOUT_MS,
  lockTimeoutMs: env.DB_LOCK_TIMEOUT_MS,
  idleInTxTimeoutMs: env.DB_IDLE_IN_TX_TIMEOUT_MS,
  statementTimeoutMs: env.DB_STATEMENT_TIMEOUT_MS,
  applicationName,
});
