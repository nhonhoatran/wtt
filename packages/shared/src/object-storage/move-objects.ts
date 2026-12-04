import { createHash, randomUUID } from 'node:crypto';
import type { ObjectStorage } from './object-storage.js';

type Source = Pick<ObjectStorage, 'list' | 'get' | 'stat' | 'delete'>;
type Destination = Pick<ObjectStorage, 'get' | 'put' | 'stat'>;

export interface MoveObjectsOptions {
  source: Source;
  destination: Destination;
  /** Safe key path ending in "/"; only keys under it move. */
  prefix: string;
  contentType?: string;
  /** Default false: list and count only; nothing is written or deleted. */
  apply?: boolean;
  /** Default false: copy and verify but leave the source key in place (a first pass, or the rollback copy). */
  removeSource?: boolean;
  /** Rejects when the destination key is readable by the public. Runs before the source is removed. */
  verifyPrivate?: (key: string) => Promise<void>;
  pageSize?: number;
}

export interface MoveObjectsResult {
  found: number;
  /** Copied and verified now. */
  copied: number;
  /** Already present and identical in the destination (an earlier run or a resumed one). */
  alreadyThere: number;
  /** Source key deleted after verification. */
  removed: number;
  /** Keys that failed copy, verification or removal: left untouched in the source, retried by the next run. */
  failed: { key: string; reason: string }[];
}

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const reasonOf = (error: unknown) => (error instanceof Error ? error.message : 'unknown error').slice(0, 200);

/**
 * Copies every object under `prefix` from `source` to `destination`, verifies it, and only then (when asked) removes the source key.
 * The key stays the same, so nothing else needs rewriting. Safe to stop and re-run: state lives in the two stores. The source is
 * never deleted unless the destination copy has the same size and SHA-256 and `verifyPrivate` passed. A per-key failure is
 * recorded and the move carries on; it never throws for one bad object.
 */
export async function moveObjects(options: MoveObjectsOptions): Promise<MoveObjectsResult> {
  const { source, destination, prefix, contentType, apply = false, removeSource = false, verifyPrivate, pageSize = 200 } = options;
  const result: MoveObjectsResult = { found: 0, copied: 0, alreadyThere: 0, removed: 0, failed: [] };
  let cursor: string | undefined;
  for (;;) {
    const page = await source.list(prefix, { limit: pageSize, startAfter: cursor });
    if (page.length === 0) break;
    cursor = page[page.length - 1]!.key;
    for (const { key } of page) {
      result.found += 1;
      if (!apply) continue;
      try {
        const bytes = await source.get(key);
        const there = await destination.stat(key);
        const matches = there !== null && there.size === bytes.length && sha256(await destination.get(key)) === sha256(bytes);
        if (!matches) {
          await destination.put(key, bytes, contentType ? { contentType } : undefined);
          const copy = await destination.get(key);
          if (copy.length !== bytes.length || sha256(copy) !== sha256(bytes)) throw new Error('copy does not match the source');
          result.copied += 1;
        } else {
          result.alreadyThere += 1;
        }
        await verifyPrivate?.(key);
        if (removeSource) {
          await source.delete(key);
          result.removed += 1;
        }
      } catch (error) {
        result.failed.push({ key, reason: reasonOf(error) });
      }
    }
    if (page.length < pageSize) break;
  }
  return result;
}

/**
 * Proves two storages are really different places before anything is deleted: a canary written through `writer` must not be
 * readable through `other`. Guards against a stale build or a config mix-up that points both at one bucket. The canary is always removed.
 */
export async function assertStoresAreDistinct(
  writer: Pick<ObjectStorage, 'put' | 'delete'>,
  other: Pick<ObjectStorage, 'stat'>,
  prefix: string,
): Promise<void> {
  const key = `${prefix}.move-canary-${randomUUID()}`;
  await writer.put(key, Buffer.from('canary'));
  try {
    if ((await other.stat(key)) !== null) throw new Error('source and destination resolve to the same storage: refusing to remove anything');
  } finally {
    await writer.delete(key);
  }
}
