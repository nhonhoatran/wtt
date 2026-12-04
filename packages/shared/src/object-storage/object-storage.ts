import type { Readable } from 'node:stream';

export interface PutOptions {
  contentType?: string;
  /** Abort and keep nothing once more than this many bytes arrive. */
  maxBytes?: number;
}

export interface StoredObjectInfo {
  key: string;
  size: number;
  lastModified: Date;
}

export interface ListOptions {
  /** Hard cap on the keys returned (at least 1). */
  limit: number;
  /** Resume after this key: only keys sorting after it are returned. */
  startAfter?: string;
}

export interface ObjectStorage {
  put(key: string, body: Buffer | Readable, options?: PutOptions): Promise<void>;
  get(key: string): Promise<Buffer>;
  /** Null when the object does not exist. */
  stat(key: string): Promise<{ size: number } | null>;
  /**
   * Keys under `prefix` (a safe key path ending in "/"), ascending, at most `limit`. The trailing slash is a hard boundary:
   * `a/abc/` never matches `a/abc1/x`. Empty when nothing is stored there.
   */
  list(prefix: string, options: ListOptions): Promise<StoredObjectInfo[]>;
  /** Idempotent: deleting a missing object is not an error. */
  delete(key: string): Promise<void>;
  /** Throws when the backend is unreachable. */
  ping(): Promise<void>;
}

export class PayloadTooLargeError extends Error {
  constructor(readonly maxBytes: number) {
    super(`payload exceeds ${maxBytes} bytes`);
    this.name = 'PayloadTooLargeError';
  }
}

const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/;

/** Keys are "a/b/c" with plain segments only; rejects traversal, absolute paths and odd characters. */
export function assertSafeKey(key: string): void {
  const ok = key.split('/').every((segment) => SAFE_SEGMENT.test(segment) && segment !== '.' && segment !== '..');
  if (!ok) throw new Error(`unsafe object key: ${JSON.stringify(key)}`);
}

/** A listing prefix is a safe key path with a trailing slash, so it can only ever match whole path segments. */
export function assertSafePrefix(prefix: string): void {
  if (!prefix.endsWith('/')) throw new Error(`object prefix must end with "/": ${JSON.stringify(prefix)}`);
  assertSafeKey(prefix.slice(0, -1));
}
