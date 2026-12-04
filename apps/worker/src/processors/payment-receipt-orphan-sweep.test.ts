import { randomUUID } from 'node:crypto';
import { PAYMENT_RECEIPT_PREFIX, receiptKeyFor } from '@kamito/shared/media';
import type { LocalObjectStorage } from '@kamito/shared/object-storage';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sweepOrphanReceipts } from './payment-receipt-orphan-sweep.js';
import { ReceiptTestWorld } from './payment-receipt-test-world.js';

const NOW = new Date('2031-06-15T10:00:00Z');
const HOUR = 3_600_000;
const logger = pino({ level: 'silent' });
const world = new ReceiptTestWorld(NOW);

const sweep = (extra: Partial<Parameters<typeof sweepOrphanReceipts>[0]> = {}) =>
  sweepOrphanReceipts({ prisma: world.prisma, storage: world.storage, logger, now: () => NOW, ...extra });

/** Puts an object and makes it `ageMs` old. */
async function put(key: string, ageMs: number): Promise<string> {
  await world.storage.put(key, Buffer.from('receipt'));
  await world.age(key, ageMs);
  return key;
}

function spyStorage(inner: LocalObjectStorage, failOn?: (key: string) => boolean) {
  const deleted: string[] = [];
  return {
    deleted,
    list: inner.list.bind(inner),
    delete: async (key: string) => {
      deleted.push(key);
      if (failOn?.(key)) throw new Error(`storage down for ${key}`);
      await inner.delete(key);
    },
  };
}
const exists = async (key: string) => (await world.storage.stat(key)) !== null;

describe('sweepOrphanReceipts (real Postgres, local storage)', () => {
  beforeAll(() => world.setup(), 60_000);
  afterAll(() => world.teardown());

  it('removes an old object the row does not name, keeps the named receipt and a fresh object (crash after upload)', async () => {
    const row = await world.receiptRow('orphan-live', 1);
    await world.age(row.receiptKey, 5 * HOUR);
    const stale = await put(receiptKeyFor(row.id, randomUUID()), 5 * HOUR);
    const fresh = await put(receiptKeyFor(row.id, randomUUID()), 10 * 60_000);
    const result = await sweep();
    expect(result).toMatchObject({ failed: 0 });
    expect(result.deleted).toBeGreaterThanOrEqual(1);
    expect(await exists(stale)).toBe(false);
    expect(await exists(row.receiptKey)).toBe(true);
    expect(await exists(fresh)).toBe(true);
    expect((await world.columns(row.id)).receiptKey).toBe(row.receiptKey);
  });

  it('removes every object of a registration whose row is gone (cascade); a second run changes nothing', async () => {
    const row = await world.receiptRow('orphan-gone', 1);
    await world.age(row.receiptKey, 3 * HOUR);
    const second = await put(receiptKeyFor(row.id, randomUUID()), 3 * HOUR);
    await world.prisma.registration.delete({ where: { id: row.id } });
    const first = await sweep();
    expect(first.failed).toBe(0);
    expect(await exists(row.receiptKey)).toBe(false);
    expect(await exists(second)).toBe(false);
    const again = spyStorage(world.storage);
    expect(await sweep({ storage: again })).toMatchObject({ deleted: 0, failed: 0 });
    expect(again.deleted).toEqual([]);
  });

  it('never touches a neighbouring folder: id X must not delete X1/ nor another registration', async () => {
    const gone = randomUUID();
    const goneKey = await put(receiptKeyFor(gone, randomUUID()), 4 * HOUR);
    const neighbour = await put(`${PAYMENT_RECEIPT_PREFIX}${gone}1/${randomUUID()}`, 4 * HOUR);
    const sibling = await world.receiptRow('neighbour-live', 1);
    await world.age(sibling.receiptKey, 4 * HOUR);
    const spy = spyStorage(world.storage);
    const result = await sweep({ storage: spy });
    expect(result.failed).toBe(0);
    expect(result.skipped).toBeGreaterThanOrEqual(1);
    expect(spy.deleted).toContain(goneKey);
    expect(spy.deleted.every((key) => key.startsWith(`${PAYMENT_RECEIPT_PREFIX}${gone}/`))).toBe(true);
    expect(await exists(goneKey)).toBe(false);
    expect(await exists(neighbour)).toBe(true);
    expect(await exists(sibling.receiptKey)).toBe(true);
    expect((await world.columns(sibling.id)).receiptKey).toBe(sibling.receiptKey);
  });

  it('counts a storage failure, leaves registration state untouched, and the next run finishes the job', async () => {
    const row = await world.receiptRow('orphan-fail', 1);
    await world.age(row.receiptKey, 3 * HOUR);
    const stale = await put(receiptKeyFor(row.id, randomUUID()), 3 * HOUR);
    const before = await world.prisma.registration.findUniqueOrThrow({ where: { id: row.id } });
    const broken = spyStorage(world.storage, () => true);
    const failed = await sweep({ storage: broken });
    expect(failed.failed).toBeGreaterThanOrEqual(1);
    expect(await exists(stale)).toBe(true);
    expect(await world.prisma.registration.findUniqueOrThrow({ where: { id: row.id } })).toEqual(before);
    expect(await sweep()).toMatchObject({ failed: 0 });
    expect(await exists(stale)).toBe(false);
    expect(await exists(row.receiptKey)).toBe(true);
  });

  it('a listing failure is a counted failure, not a crash', async () => {
    const storage = { list: async () => { throw new Error('private bucket not configured'); }, delete: async () => undefined };
    expect(await sweep({ storage })).toEqual({ deleted: 0, failed: 1, skipped: 0 });
  });

  it('pages with a cursor so a long prefix is covered over several runs without cutting a folder in half', async () => {
    const ids = [randomUUID(), randomUUID(), randomUUID()].sort();
    const keys: string[] = [];
    for (const id of ids) for (let i = 0; i < 2; i += 1) keys.push(await put(receiptKeyFor(id, randomUUID()), 3 * HOUR));
    let next: string | undefined;
    let runs = 0;
    do {
      const result = await sweep({ pageSize: 3, startAfter: next });
      expect(result.failed).toBe(0);
      next = result.next;
      runs += 1;
    } while (next && runs < 50);
    expect(runs).toBeGreaterThan(1);
    for (const key of keys) expect(await exists(key)).toBe(false);
  });
});
