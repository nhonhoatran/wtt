import { randomUUID } from 'node:crypto';
import { createPrismaClient, type PrismaClient } from '@kamito/db';
import { API_DB_POOL_DEFAULTS, type DbPoolSettings } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toErrorBody } from '../src/common/filters/http-exception.filter.js';
import { AuthTestKit } from './support/auth-test-kit.js';

let kit: AuthTestKit;
const clients: PrismaClient[] = [];
const connectionString = (): string => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  return url;
};

/** A single-connection client with tight timeouts so each failure mode is provoked for real and quickly. */
const tightClient = (overrides: Partial<DbPoolSettings> = {}): PrismaClient => {
  const client = createPrismaClient({
    connectionString: connectionString(),
    pool: { ...API_DB_POOL_DEFAULTS, max: 1, connectTimeoutMs: 200, lockTimeoutMs: 200, idleInTxTimeoutMs: 0, applicationName: 'kamito-e2e-p03', ...overrides },
  });
  clients.push(client);
  return client;
};

/** Runs `during` while `hold` keeps a transaction open on `holder`; always releases and rolls back. */
async function whileHolding(holder: PrismaClient, hold: (tx: Parameters<Parameters<PrismaClient['$transaction']>[0]>[0]) => Promise<unknown>, during: () => Promise<unknown>): Promise<unknown> {
  let release!: () => void;
  let ready!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const started = new Promise<void>((resolve) => { ready = resolve; });
  const held = holder.$transaction(async (tx) => {
    await hold(tx);
    ready();
    await gate;
    throw new Error('rollback-held-transaction');
  }, { timeout: 15_000 }).catch((error: unknown) => error);
  try {
    await Promise.race([started, held]);
    return await during().then(() => undefined, (error: unknown) => error);
  } finally {
    release();
    await held;
  }
}

beforeAll(async () => { kit = await AuthTestKit.start(); });
afterAll(async () => {
  await Promise.allSettled(clients.map((client) => client.$disconnect()));
  await kit?.close();
});

describe('API database session settings', () => {
  it('applies lock_timeout, idle_in_transaction_session_timeout and application_name to app sessions', async () => {
    const rows = await kit.prisma.$queryRaw<Array<{ lock_timeout: string; idle_tx: string; app: string }>>`
      SELECT current_setting('lock_timeout') AS lock_timeout,
             current_setting('idle_in_transaction_session_timeout') AS idle_tx,
             current_setting('application_name') AS app`;
    expect(rows[0]).toEqual({ lock_timeout: '10s', idle_tx: '1min', app: 'kamito-api' });
  });

  it('does not send a timeout that is 0 (PgBouncer-safe) but still names the application', async () => {
    const client = tightClient({ lockTimeoutMs: 0, idleInTxTimeoutMs: 0, statementTimeoutMs: 0, applicationName: 'kamito-e2e-p03-off' });
    const rows = await client.$queryRaw<Array<{ lock_timeout: string; idle_tx: string; statement: string; app: string }>>`
      SELECT current_setting('lock_timeout') AS lock_timeout,
             current_setting('idle_in_transaction_session_timeout') AS idle_tx,
             current_setting('statement_timeout') AS statement,
             current_setting('application_name') AS app`;
    expect(rows[0]).toEqual({ lock_timeout: '0', idle_tx: '0', statement: '0', app: 'kamito-e2e-p03-off' });
  });
});

describe('real database failures map to retryable responses', () => {
  it('pool exhaustion (connect timeout) -> 503 DB_BUSY_RETRY + Retry-After', async () => {
    const client = tightClient();
    const error = await whileHolding(client, (tx) => tx.$queryRaw`SELECT 1`, () => client.$queryRaw`SELECT 2`);
    expect(error).toBeInstanceOf(Error);
    expect(toErrorBody(error)).toMatchObject({ status: 503, body: { error: { code: 'DB_BUSY_RETRY' } }, headers: { 'Retry-After': '2' } });
  });

  it('interactive transaction that cannot start within maxWait -> 503 DB_BUSY_RETRY', async () => {
    const client = tightClient({ connectTimeoutMs: 5_000 });
    const error = await whileHolding(client, (tx) => tx.$queryRaw`SELECT 1`, () => client.$transaction(async (tx) => tx.$queryRaw`SELECT 2`, { maxWait: 100 }));
    expect(error).toBeInstanceOf(Error);
    expect(toErrorBody(error)).toMatchObject({ status: 503, body: { error: { code: 'DB_BUSY_RETRY' } } });
  });

  it('a query beyond statement_timeout (57014) -> 503 DB_BUSY_RETRY + Retry-After, not a write conflict', async () => {
    const client = tightClient({ connectTimeoutMs: 5_000, statementTimeoutMs: 200 });
    const error = await client.$queryRaw`SELECT pg_sleep(2)`.then(() => undefined, (failure: unknown) => failure);
    expect(error).toBeInstanceOf(Error);
    expect(toErrorBody(error)).toMatchObject({ status: 503, body: { error: { code: 'DB_BUSY_RETRY' } }, headers: { 'Retry-After': '2' } });
  });

  it('advisory-lock wait beyond lock_timeout -> 409 CONCURRENT_UPDATE_RETRY', async () => {
    const holder = tightClient();
    const waiter = tightClient();
    const key = Date.now() * 1000 + Math.floor(Math.random() * 1000);

    const error = await whileHolding(
      holder,
      (tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(${key})`,
      () => waiter.$transaction(async (tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(${key})`),
    );
    expect(error).toBeInstanceOf(Error);
    expect(toErrorBody(error)).toMatchObject({ status: 409, body: { error: { code: 'CONCURRENT_UPDATE_RETRY' } } });
  });

  it('model update on a row locked by another transaction -> 409 CONCURRENT_UPDATE_RETRY', async () => {
    const key = `e2e-p03-lock-${randomUUID()}`;
    await kit.prisma.appSetting.create({ data: { key, value: 1 } });
    try {
      const holder = tightClient();
      const waiter = tightClient();
      const error = await whileHolding(
        holder,
        (tx) => tx.appSetting.update({ where: { key }, data: { value: 2 } }),
        () => waiter.appSetting.update({ where: { key }, data: { value: 3 } }),
      );
      expect(error).toBeInstanceOf(Error);
      expect(toErrorBody(error)).toMatchObject({ status: 409, body: { error: { code: 'CONCURRENT_UPDATE_RETRY' } } });
    } finally {
      await kit.prisma.appSetting.deleteMany({ where: { key } });
    }
  });
});
