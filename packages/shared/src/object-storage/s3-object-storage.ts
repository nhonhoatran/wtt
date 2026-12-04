import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';
import { byteLimit } from './byte-limit.js';
import { IMPORT_FILE_PREFIX, INCOMING_PREFIX, PAYMENT_RECEIPT_PREFIX } from '../media/media-contract.js';
import { assertSafeKey, assertSafePrefix, type ListOptions, type ObjectStorage, type PutOptions, type StoredObjectInfo } from './object-storage.js';

export interface S3StorageConfig {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Private bucket for incoming/ and payment receipt objects (receipts are refused without it); unset keeps them in `bucket`. */
  incomingBucket?: string;
  /** Also keep import workbooks (private/imports/) in `incomingBucket`. Off until the existing objects were moved. */
  importsPrivate?: boolean;
  forcePathStyle: boolean;
}

const REQUEST_TIMEOUT_MS = 30_000;
const CONNECT_TIMEOUT_MS = 5_000;

async function collect(source: Readable, maxBytes: number | undefined): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const sink = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk);
      callback();
    },
  });
  if (maxBytes === undefined) await pipeline(source, sink);
  else await pipeline(source, byteLimit(maxBytes), sink);
  return Buffer.concat(chunks);
}

/** Streams are capped by maxBytes and buffered before PutObject, which needs a known length. */
export class S3ObjectStorage implements ObjectStorage {
  private readonly client: S3Client;

  constructor(private readonly config: S3StorageConfig) {
    this.client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      forcePathStyle: config.forcePathStyle,
      // A hung request must not hold a socket (and the upload stream) until the OS gives up.
      requestHandler: { requestTimeout: REQUEST_TIMEOUT_MS, connectionTimeout: CONNECT_TIMEOUT_MS },
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    });
  }

  private bucketFor(key: string): string {
    if (key.startsWith(PAYMENT_RECEIPT_PREFIX)) {
      if (!this.config.incomingBucket) throw new Error('payment receipts need the private bucket (S3_INCOMING_BUCKET)');
      return this.config.incomingBucket;
    }
    if (this.config.importsPrivate && this.config.incomingBucket && key.startsWith(IMPORT_FILE_PREFIX)) return this.config.incomingBucket;
    return this.config.incomingBucket && key.startsWith(INCOMING_PREFIX) ? this.config.incomingBucket : this.config.bucket;
  }

  async put(key: string, body: Buffer | Readable, options: PutOptions = {}): Promise<void> {
    assertSafeKey(key);
    const bytes = Buffer.isBuffer(body) ? body : await collect(body, options.maxBytes);
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucketFor(key), Key: key, Body: bytes, ContentType: options.contentType }),
    );
  }

  async get(key: string): Promise<Buffer> {
    assertSafeKey(key);
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucketFor(key), Key: key }));
    if (!res.Body) throw new Error(`empty body for ${key}`);
    return Buffer.from(await res.Body.transformToByteArray());
  }

  async stat(key: string): Promise<{ size: number } | null> {
    assertSafeKey(key);
    try {
      const res = await this.client.send(new HeadObjectCommand({ Bucket: this.bucketFor(key), Key: key }));
      return { size: res.ContentLength ?? 0 };
    } catch (error) {
      const { name, $metadata } = error as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (name === 'NotFound' || name === 'NoSuchKey' || $metadata?.httpStatusCode === 404) return null;
      throw error;
    }
  }

  async list(prefix: string, { limit, startAfter }: ListOptions): Promise<StoredObjectInfo[]> {
    assertSafePrefix(prefix);
    const Bucket = this.bucketFor(prefix);
    const found: StoredObjectInfo[] = [];
    let cursor = startAfter;
    const cap = Math.max(1, limit);
    while (found.length < cap) {
      const page = await this.client.send(new ListObjectsV2Command({ Bucket, Prefix: prefix, StartAfter: cursor, MaxKeys: Math.min(1000, cap - found.length) }));
      for (const item of page.Contents ?? []) {
        // No modified time: never report it, so no age rule can ever treat it as old.
        if (item.Key?.startsWith(prefix) && item.LastModified) found.push({ key: item.Key, size: item.Size ?? 0, lastModified: item.LastModified });
      }
      if (!page.IsTruncated || !page.Contents?.length) break;
      cursor = page.Contents[page.Contents.length - 1]!.Key;
    }
    return found;
  }

  async delete(key: string): Promise<void> {
    assertSafeKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucketFor(key), Key: key }));
  }

  async ping(): Promise<void> {
    const buckets = new Set([this.config.bucket, this.config.incomingBucket].filter((name): name is string => !!name));
    for (const Bucket of buckets) await this.client.send(new HeadBucketCommand({ Bucket }));
  }

  destroy(): void {
    this.client.destroy();
  }
}
