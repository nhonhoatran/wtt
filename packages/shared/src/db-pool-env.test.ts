import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { API_DB_POOL_DEFAULTS, dbPoolEnvShape, dbPoolSettings, WORKER_DB_POOL_DEFAULTS } from './db-pool-env.js';
import { parseEnv } from './env-validation.js';

const api = z.object(dbPoolEnvShape(API_DB_POOL_DEFAULTS));
const worker = z.object(dbPoolEnvShape(WORKER_DB_POOL_DEFAULTS));

describe('dbPoolEnvShape', () => {
  it('applies API defaults when nothing is set', () => {
    expect(parseEnv(api, {})).toEqual({
      DB_POOL_MAX: 10, DB_POOL_CONNECT_TIMEOUT_MS: 2000, DB_POOL_IDLE_TIMEOUT_MS: 10000,
      DB_LOCK_TIMEOUT_MS: 10000, DB_IDLE_IN_TX_TIMEOUT_MS: 60000, DB_STATEMENT_TIMEOUT_MS: 15000,
    });
  });

  it('applies worker defaults (max 8, lock and idle-in-tx off)', () => {
    expect(parseEnv(worker, {})).toMatchObject({ DB_POOL_MAX: 8, DB_POOL_CONNECT_TIMEOUT_MS: 120000, DB_LOCK_TIMEOUT_MS: 0, DB_IDLE_IN_TX_TIMEOUT_MS: 0 });
  });

  it('treats empty strings as unset (compose passes empty values)', () => {
    expect(parseEnv(api, { DB_POOL_MAX: '', DB_LOCK_TIMEOUT_MS: '' })).toMatchObject({ DB_POOL_MAX: 10, DB_LOCK_TIMEOUT_MS: 10000 });
  });

  it('allows 0 for timeouts so they can be switched off behind PgBouncer', () => {
    expect(parseEnv(api, { DB_LOCK_TIMEOUT_MS: '0', DB_IDLE_IN_TX_TIMEOUT_MS: '0', DB_STATEMENT_TIMEOUT_MS: '0', DB_POOL_IDLE_TIMEOUT_MS: '0' }))
      .toMatchObject({ DB_LOCK_TIMEOUT_MS: 0, DB_IDLE_IN_TX_TIMEOUT_MS: 0, DB_STATEMENT_TIMEOUT_MS: 0, DB_POOL_IDLE_TIMEOUT_MS: 0 });
  });

  it.each([['0'], ['101'], ['1.5'], ['abc']])('rejects DB_POOL_MAX=%s', (value) => {
    expect(() => parseEnv(api, { DB_POOL_MAX: value })).toThrow(/DB_POOL_MAX/);
  });

  it('rejects a connect timeout below 100 ms and negative timeouts', () => {
    expect(() => parseEnv(api, { DB_POOL_CONNECT_TIMEOUT_MS: '99' })).toThrow(/DB_POOL_CONNECT_TIMEOUT_MS/);
    expect(() => parseEnv(api, { DB_STATEMENT_TIMEOUT_MS: '-1' })).toThrow(/DB_STATEMENT_TIMEOUT_MS/);
  });
});

describe('dbPoolSettings', () => {
  it('maps env names to settings and carries the application name', () => {
    expect(dbPoolSettings(parseEnv(api, { DB_POOL_MAX: '4', DB_STATEMENT_TIMEOUT_MS: '15000' }), 'kamito-api')).toEqual({
      max: 4, connectTimeoutMs: 2000, idleTimeoutMs: 10000, lockTimeoutMs: 10000, idleInTxTimeoutMs: 60000, statementTimeoutMs: 15000, applicationName: 'kamito-api',
    });
  });
});
