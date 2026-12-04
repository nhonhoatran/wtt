import { describe, expect, it } from 'vitest';
import { assertReceiptStorageConfigured, ReceiptStorageSetupError } from '../e2e/support/receipt-storage-guard';

describe('assertReceiptStorageConfigured', () => {
  it('accepts the local driver and a private incoming bucket distinct from the main one', () => {
    expect(() => assertReceiptStorageConfigured({ STORAGE_DRIVER: 'local' })).not.toThrow();
    expect(() => assertReceiptStorageConfigured({ STORAGE_DRIVER: 's3', S3_BUCKET: 'main', S3_INCOMING_BUCKET: 'private' })).not.toThrow();
  });

  it('fails with a clear setup error for s3 without a private bucket, with the same bucket, and for an unset driver', () => {
    for (const env of [
      { STORAGE_DRIVER: 's3', S3_BUCKET: 'main' },
      { STORAGE_DRIVER: 's3', S3_BUCKET: 'main', S3_INCOMING_BUCKET: 'main' },
      { STORAGE_DRIVER: 's3', S3_BUCKET: 'main', S3_INCOMING_BUCKET: '' },
      { S3_BUCKET: 'main' },
    ]) {
      expect(() => assertReceiptStorageConfigured(env)).toThrow(ReceiptStorageSetupError);
    }
    expect(() => assertReceiptStorageConfigured({})).toThrow(/private receipt storage is not configured/);
  });
});
