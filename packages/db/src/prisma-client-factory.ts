import { PrismaPg } from '@prisma/adapter-pg';
import type { DbPoolSettings } from '@kamito/shared';
import { PrismaClient } from './generated/prisma/client.js';

export interface CreatePrismaClientOptions {
  connectionString: string;
  log?: Array<'query' | 'info' | 'warn' | 'error'>;
  /** Pool size and session timeouts; omitted keeps the pg defaults (CLIs, seeds, test clients). */
  pool?: DbPoolSettings;
}

/** A 0 timeout is not sent at all, so PgBouncer in transaction mode never sees an unknown startup parameter. */
function pgConfig(connectionString: string, pool?: DbPoolSettings) {
  if (!pool) return { connectionString };
  return {
    connectionString,
    max: pool.max,
    connectionTimeoutMillis: pool.connectTimeoutMs,
    idleTimeoutMillis: pool.idleTimeoutMs,
    ...(pool.lockTimeoutMs > 0 && { lock_timeout: pool.lockTimeoutMs }),
    ...(pool.idleInTxTimeoutMs > 0 && { idle_in_transaction_session_timeout: pool.idleInTxTimeoutMs }),
    ...(pool.statementTimeoutMs > 0 && { statement_timeout: pool.statementTimeoutMs }),
    ...(pool.applicationName && { application_name: pool.applicationName }),
  };
}

export function buildPrismaClientOptions(options: CreatePrismaClientOptions) {
  return {
    adapter: new PrismaPg(pgConfig(options.connectionString, options.pool)),
    log: options.log ?? [],
  };
}

export function createPrismaClient(options: CreatePrismaClientOptions): PrismaClient {
  return new PrismaClient(buildPrismaClientOptions(options));
}
