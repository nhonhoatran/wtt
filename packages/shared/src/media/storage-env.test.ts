import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { refineStorageEnv, storageEnvShape } from './storage-env.js';

const schema = z.object(storageEnvShape).superRefine(refineStorageEnv);
const s3 = { STORAGE_DRIVER: 's3', S3_ENDPOINT: 'http://s3', S3_REGION: 'r', S3_ACCESS_KEY_ID: 'k', S3_SECRET_ACCESS_KEY: 's', S3_BUCKET: 'main' };

describe('S3_IMPORTS_PRIVATE', () => {
  it('defaults to false and is accepted with a distinct private bucket', () => {
    expect(schema.parse({ ...s3 }).S3_IMPORTS_PRIVATE).toBe(false);
    expect(schema.safeParse({ ...s3, S3_INCOMING_BUCKET: 'private', S3_IMPORTS_PRIVATE: 'true' }).success).toBe(true);
  });

  it('is refused at boot without a private bucket or with the main bucket, so imports never fall back to the public namespace silently', () => {
    for (const extra of [{}, { S3_INCOMING_BUCKET: 'main' }]) {
      const result = schema.safeParse({ ...s3, ...extra, S3_IMPORTS_PRIVATE: 'true' });
      expect(result.success).toBe(false);
      expect(JSON.stringify(result.error?.issues)).toContain('S3_IMPORTS_PRIVATE');
    }
  });
});
