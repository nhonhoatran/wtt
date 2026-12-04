import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalObjectStorage } from './local-object-storage.js';
import { assertStoresAreDistinct, moveObjects } from './move-objects.js';

const PREFIX = 'private/imports/';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Rehearsal on local storage: two directories stand in for the public-bucket namespace and the private bucket. */
describe('moveObjects (private imports rehearsal)', () => {
  let root: string;
  let source: LocalObjectStorage;
  let destination: LocalObjectStorage;
  const keys = ['a.xlsx', 'b.xlsx', 'c.xlsx'].map((name) => `${PREFIX}${name}`);

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'kamito-move-'));
    source = new LocalObjectStorage(path.join(root, 'main'));
    destination = new LocalObjectStorage(path.join(root, 'private'));
    for (const key of keys) await source.put(key, Buffer.from(`workbook ${key}`));
    await source.put('private/payment-receipts/r/x', Buffer.from('receipt'));
    await source.put('private/imports-old/z.xlsx', Buffer.from('neighbour'));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it('dry run lists and counts but changes nothing', async () => {
    const result = await moveObjects({ source, destination, prefix: PREFIX });
    expect(result).toMatchObject({ found: 3, copied: 0, removed: 0, failed: [] });
    expect(await destination.stat(keys[0]!)).toBeNull();
    expect(await source.stat(keys[0]!)).not.toBeNull();
  });

  it('copies, verifies, checks privacy, then removes the source; other prefixes stay', async () => {
    const checked: string[] = [];
    const result = await moveObjects({ source, destination, prefix: PREFIX, contentType: XLSX, apply: true, removeSource: true, pageSize: 2, verifyPrivate: async (key) => { checked.push(key); } });
    expect(result).toMatchObject({ found: 3, copied: 3, removed: 3, failed: [] });
    expect(checked).toEqual(keys);
    for (const key of keys) {
      expect((await destination.get(key)).toString()).toBe(`workbook ${key}`);
      expect(await source.stat(key)).toBeNull();
    }
    expect(await source.stat('private/payment-receipts/r/x')).not.toBeNull();
    expect(await source.stat('private/imports-old/z.xlsx')).not.toBeNull();
    expect(await destination.stat('private/imports-old/z.xlsx')).toBeNull();
  });

  it('keeps the source when the copy-only pass runs, and a second run with removal finishes without recopying', async () => {
    expect(await moveObjects({ source, destination, prefix: PREFIX, apply: true })).toMatchObject({ copied: 3, removed: 0 });
    for (const key of keys) expect(await source.stat(key)).not.toBeNull();
    const second = await moveObjects({ source, destination, prefix: PREFIX, apply: true, removeSource: true });
    expect(second).toMatchObject({ copied: 0, alreadyThere: 3, removed: 3, failed: [] });
  });

  it('never removes a source key whose copy cannot be verified, and resumes after the fault is fixed', async () => {
    const flaky = Object.assign(Object.create(destination) as LocalObjectStorage, {
      // The destination silently keeps different bytes for one key (a corrupt write).
      put: async (key: string, body: Buffer | import('node:stream').Readable) => destination.put(key, key === keys[1] ? Buffer.from('corrupt') : (body as Buffer)),
    });
    const first = await moveObjects({ source, destination: flaky, prefix: PREFIX, apply: true, removeSource: true });
    expect(first.failed.map((item) => item.key)).toEqual([keys[1]]);
    expect(first.removed).toBe(2);
    expect(await source.stat(keys[1]!)).not.toBeNull();
    await destination.delete(keys[1]!);
    const resumed = await moveObjects({ source, destination, prefix: PREFIX, apply: true, removeSource: true });
    expect(resumed).toMatchObject({ found: 1, copied: 1, removed: 1, failed: [] });
    expect((await destination.get(keys[1]!)).toString()).toBe(`workbook ${keys[1]}`);
  });

  it('keeps the source when the destination is publicly readable', async () => {
    const result = await moveObjects({ source, destination, prefix: PREFIX, apply: true, removeSource: true, verifyPrivate: async () => { throw new Error('anonymous read returned 200'); } });
    expect(result.removed).toBe(0);
    expect(result.failed).toHaveLength(3);
    expect(result.failed[0]!.reason).toContain('anonymous read');
    for (const key of keys) expect(await source.stat(key)).not.toBeNull();
  });

  it('a different object already at the destination key is overwritten by the verified copy, not trusted', async () => {
    await destination.put(keys[0]!, Buffer.from('stale'));
    const result = await moveObjects({ source, destination, prefix: PREFIX, apply: true, removeSource: true });
    expect(result.failed).toEqual([]);
    expect((await destination.get(keys[0]!)).toString()).toBe(`workbook ${keys[0]}`);
  });

  it('canary: passes for two different stores, refuses for one store seen twice, and always cleans up', async () => {
    await expect(assertStoresAreDistinct(destination, source, PREFIX)).resolves.toBeUndefined();
    await expect(assertStoresAreDistinct(destination, destination, PREFIX)).rejects.toThrow(/same storage/);
    expect((await destination.list(PREFIX, { limit: 10 })).filter((item) => item.key.includes('canary'))).toEqual([]);
  });
});
