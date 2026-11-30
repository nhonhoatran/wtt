import { describe, expect, it } from 'vitest';
import { loadWorkerEnv } from './worker-env.js';

const base = {
  APP_ENV: 'staging',
  TZ: 'UTC',
  DATABASE_URL: 'postgresql://u@h/db',
  REDIS_URL: 'redis://h:6379',
  QUEUE_PREFIX: 'kamito-tt:staging',
  STORAGE_DRIVER: 'local',
  UPLOAD_MAX_IMAGE_BYTES: '5242880',
  UPLOAD_ALLOWED_IMAGE_TYPES: 'image/jpeg,image/png',
  MEDIA_IMAGE_VARIANT_WIDTHS: '320,640',
  IMPORT_MAX_FILE_BYTES: '5242880',
  IMPORT_MAX_UNZIPPED_BYTES: '52428800',
  IMPORT_MAX_ROWS: '5000',
  CLIENT_INTERNAL_URL: 'http://client:3000',
  REVALIDATE_SECRET: 'test-revalidate-secret-0123456789abcdef',
  PUBLIC_SITE_URL: 'http://localhost:3001',
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: '1025',
  MAIL_FROM: 'Kamito <no-reply@example.vn>',
};

describe('loadWorkerEnv', () => {
  it('applies the worker DB pool defaults (one client, max 8, lock and idle-in-tx timeouts off)', () => {
    expect(loadWorkerEnv(base)).toMatchObject({
      DB_POOL_MAX: 8, DB_POOL_CONNECT_TIMEOUT_MS: 120_000, DB_POOL_IDLE_TIMEOUT_MS: 10_000,
      DB_LOCK_TIMEOUT_MS: 0, DB_IDLE_IN_TX_TIMEOUT_MS: 0, DB_STATEMENT_TIMEOUT_MS: 0,
    });
  });

  it('reads DB pool overrides and treats empty compose values as unset', () => {
    expect(loadWorkerEnv({ ...base, DB_POOL_MAX: '12', DB_LOCK_TIMEOUT_MS: '5000' })).toMatchObject({ DB_POOL_MAX: 12, DB_LOCK_TIMEOUT_MS: 5000 });
    expect(loadWorkerEnv({ ...base, DB_POOL_MAX: '', DB_LOCK_TIMEOUT_MS: '' })).toMatchObject({ DB_POOL_MAX: 8, DB_LOCK_TIMEOUT_MS: 0 });
    expect(() => loadWorkerEnv({ ...base, DB_POOL_MAX: '0' })).toThrow(/DB_POOL_MAX/);
  });

  it('parses a valid env with defaults', () => {
    expect(loadWorkerEnv(base)).toMatchObject({ WORKER_HEALTH_PORT: 3010, LOG_LEVEL: 'info', MEDIA_WORKER_CONCURRENCY: 2, IMPORT_WORKER_CONCURRENCY: 1 });
    expect(loadWorkerEnv(base)).toMatchObject({ SMTP_SECURE: false, PUBLIC_MAIL_WORKER_CONCURRENCY: 2, SMTP_PORT: 1025 });
    expect(loadWorkerEnv(base)).toMatchObject({ RANKING_WORKER_CONCURRENCY: 1, RANKING_DIRTY_SWEEP_INTERVAL_MINUTES: 10 });
  });

  it('rejects a prefix belonging to another environment', () => {
    expect(() => loadWorkerEnv({ ...base, QUEUE_PREFIX: 'kamito-tt:production' })).toThrow(/QUEUE_PREFIX/);
  });

  it('names a missing variable', () => {
    expect(() => loadWorkerEnv({ ...base, REDIS_URL: undefined })).toThrow(/REDIS_URL: missing/);
  });

  it('requires S3_* only for the s3 driver', () => {
    expect(() => loadWorkerEnv({ ...base, STORAGE_DRIVER: 's3' })).toThrow(/S3_BUCKET/);
    expect(loadWorkerEnv({ ...base, STORAGE_DRIVER: 's3', S3_ENDPOINT: 'http://h', S3_REGION: 'r', S3_ACCESS_KEY_ID: 'a', S3_SECRET_ACCESS_KEY: 'b', S3_BUCKET: 'c' }).S3_BUCKET).toBe('c');
  });

  it.each(['SMTP_HOST', 'SMTP_PORT', 'MAIL_FROM', 'PUBLIC_SITE_URL'])('names missing %s', (name) => {
    expect(() => loadWorkerEnv({ ...base, [name]: undefined })).toThrow(new RegExp(`${name}: missing`));
  });

  it('requires SMTP_USER and SMTP_PASSWORD together', () => {
    expect(() => loadWorkerEnv({ ...base, SMTP_USER: 'u' })).toThrow(/SMTP_PASSWORD/);
    expect(() => loadWorkerEnv({ ...base, SMTP_PASSWORD: 'p' })).toThrow(/SMTP_PASSWORD/);
    expect(loadWorkerEnv({ ...base, SMTP_USER: 'u', SMTP_PASSWORD: 'p' })).toMatchObject({ SMTP_USER: 'u', SMTP_PASSWORD: 'p' });
  });

  it('parses SMTP_SECURE and rejects other values', () => {
    expect(loadWorkerEnv({ ...base, SMTP_SECURE: 'true' }).SMTP_SECURE).toBe(true);
    expect(loadWorkerEnv({ ...base, SMTP_SECURE: 'false' }).SMTP_SECURE).toBe(false);
    expect(() => loadWorkerEnv({ ...base, SMTP_SECURE: 'yes' })).toThrow(/SMTP_SECURE/);
  });

  it('rejects invalid variant widths', () => {
    expect(() => loadWorkerEnv({ ...base, MEDIA_IMAGE_VARIANT_WIDTHS: '320,abc' })).toThrow(/MEDIA_IMAGE_VARIANT_WIDTHS/);
  });
});
