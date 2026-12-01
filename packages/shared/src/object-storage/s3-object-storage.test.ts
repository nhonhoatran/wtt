import { S3Client } from '@aws-sdk/client-s3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PAYMENT_RECEIPT_PREFIX, receiptKeyFor } from '../media/media-contract.js';
import { hasPrivateStorage } from '../media/storage-env.js';
import { S3ObjectStorage } from './s3-object-storage.js';

const config = { endpoint: 'http://s3.test', region: 'us-east-1', accessKeyId: 'k', secretAccessKey: 's', bucket: 'main', forcePathStyle: true };

function recordCalls() {
  const calls: { command: string; bucket: string; key?: string }[] = [];
  vi.spyOn(S3Client.prototype, 'send').mockImplementation((async (command: { constructor: { name: string }; input: { Bucket: string; Key?: string } }) => {
    calls.push({ command: command.constructor.name, bucket: command.input.Bucket, key: command.input.Key });
    return { ContentLength: 3 };
  }) as never);
  return calls;
}

describe('S3ObjectStorage incoming bucket', () => {
  afterEach(() => vi.restoreAllMocks());

  it('routes incoming/ keys to the private bucket and everything else to the main one', async () => {
    const calls = recordCalls();
    const storage = new S3ObjectStorage({ ...config, incomingBucket: 'private' });
    await storage.put('incoming/tier-logo/a', Buffer.from('x'));
    await storage.stat('incoming/tier-logo/a');
    await storage.delete('incoming/tier-logo/a');
    await storage.put('public/tier-logo/2026/a-320.webp', Buffer.from('x'));
    expect(calls.map((call) => call.bucket)).toEqual(['private', 'private', 'private', 'main']);
    storage.destroy();
  });

  it('routes only the receipt prefix of private/ to the private bucket; imports and public/ stay in the main one', async () => {
    const calls = recordCalls();
    const storage = new S3ObjectStorage({ ...config, incomingBucket: 'private' });
    await storage.put('private/payment-receipts/r1/u1', Buffer.from('x'));
    await storage.stat('private/payment-receipts/r1/u1');
    await storage.delete('private/payment-receipts/r1/u1');
    await storage.put('private/imports/x.xlsx', Buffer.from('x'));
    await storage.stat('private/imports/x.xlsx');
    await storage.put('public/x', Buffer.from('x'));
    expect(calls.map((call) => call.bucket)).toEqual(['private', 'private', 'private', 'main', 'main', 'main']);
    storage.destroy();
  });

  it('refuses receipt keys when no private bucket is configured (fail closed), but still serves other keys', async () => {
    const calls = recordCalls();
    const storage = new S3ObjectStorage(config);
    const key = 'private/payment-receipts/r1/u1';
    await expect(storage.put(key, Buffer.from('x'))).rejects.toThrow(/private bucket/);
    await expect(storage.get(key)).rejects.toThrow(/private bucket/);
    await expect(storage.stat(key)).rejects.toThrow(/private bucket/);
    await expect(storage.delete(key)).rejects.toThrow(/private bucket/);
    expect(calls).toEqual([]);
    await storage.put('private/imports/x.xlsx', Buffer.from('x'));
    expect(calls.map((call) => call.bucket)).toEqual(['main']);
    storage.destroy();
  });

  it('builds receipt keys under the receipt prefix', () => {
    expect(PAYMENT_RECEIPT_PREFIX).toBe('private/payment-receipts/');
    expect(receiptKeyFor('reg-1', 'uuid-1')).toBe('private/payment-receipts/reg-1/uuid-1');
  });

  it('hasPrivateStorage fails closed: local, or a private bucket different from the main one', () => {
    expect(hasPrivateStorage({ STORAGE_DRIVER: 'local', S3_INCOMING_BUCKET: undefined, S3_BUCKET: undefined })).toBe(true);
    expect(hasPrivateStorage({ STORAGE_DRIVER: 's3', S3_INCOMING_BUCKET: 'priv', S3_BUCKET: 'main' })).toBe(true);
    expect(hasPrivateStorage({ STORAGE_DRIVER: 's3', S3_INCOMING_BUCKET: undefined, S3_BUCKET: 'main' })).toBe(false);
    expect(hasPrivateStorage({ STORAGE_DRIVER: 's3', S3_INCOMING_BUCKET: 'main', S3_BUCKET: 'main' })).toBe(false);
  });

  it('keeps incoming/ in the main bucket when no private bucket is configured and pings both when set', async () => {
    const calls = recordCalls();
    const single = new S3ObjectStorage(config);
    await single.put('incoming/tier-logo/a', Buffer.from('x'));
    await single.ping();
    expect(calls.map((call) => call.bucket)).toEqual(['main', 'main']);

    calls.length = 0;
    const split = new S3ObjectStorage({ ...config, incomingBucket: 'private' });
    await split.ping();
    expect(calls.map((call) => call.bucket).sort()).toEqual(['main', 'private']);
    single.destroy();
    split.destroy();
  });
});
