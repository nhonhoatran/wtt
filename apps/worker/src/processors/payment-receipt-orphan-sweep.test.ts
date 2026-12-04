import { randomUUID } from 'node:crypto';
import { PAYMENT_RECEIPT_PREFIX, receiptKeyFor } from '@kamito/shared/media';
import type { LocalObjectStorage } from '@kamito/shared/object-storage';
import { pino } from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sweepOrphanReceipts } from './payment-receipt-orphan-sweep.js';
import { ReceiptTestWorld } from './payment-receipt-test-world.js';

const NOW = new Date('2031-06-15T10:00:00Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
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

/** A registration with a live receipt, so a run sees at least one folder that still has its row. */
async function anchor(label: string) {
  const row = await world.receiptRow(label, 1);
  await world.age(row.receiptKey, 2 * HOUR);
  return row;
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
  // Every test starts from an empty store, so the folder counts the breaker sees are the test's own.
  beforeEach(async () => {
    for (const { key } of await world.storage.list(PAYMENT_RECEIPT_PREFIX, { limit: 10_000 })) await world.storage.delete(key);
  });

  it('live row: removes an old object the row does not name, keeps the named receipt and a fresh object (crash after upload)', async () => {
    const row = await anchor('orphan-live');
    const stale = await put(receiptKeyFor(row.id, randomUUID()), 5 * HOUR);
    const fresh = await put(receiptKeyFor(row.id, randomUUID()), 10 * 60_000);
    expect(await sweep()).toMatchObject({ deleted: 1, failed: 0, held: 0 });
    expect(await exists(stale)).toBe(false);
    expect(await exists(row.receiptKey)).toBe(true);
    expect(await exists(fresh)).toBe(true);
    expect((await world.columns(row.id)).receiptKey).toBe(row.receiptKey);
  });

  it('row gone: waits 7 days after the newest object, then removes the whole folder; a second run changes nothing', async () => {
    await anchor('gone-anchor');
    const gone = await anchor('orphan-gone');
    const old = await put(receiptKeyFor(gone.id, randomUUID()), 9 * DAY);
    const young = await put(receiptKeyFor(gone.id, randomUUID()), 3 * DAY);
    await world.age(gone.receiptKey, 9 * DAY);
    await world.prisma.registration.delete({ where: { id: gone.id } });

    expect(await sweep()).toMatchObject({ deleted: 0, held: 0 });
    for (const key of [gone.receiptKey, old, young]) expect(await exists(key)).toBe(true);

    await world.age(young, 8 * DAY);
    expect(await sweep()).toMatchObject({ deleted: 3, failed: 0 });
    for (const key of [gone.receiptKey, old, young]) expect(await exists(key)).toBe(false);
    const again = spyStorage(world.storage);
    expect(await sweep({ storage: again })).toMatchObject({ deleted: 0, failed: 0 });
    expect(again.deleted).toEqual([]);
  });

  it('circuit breaker: more than 20 row-gone folders deletes none of them, logs an error and reports; live-row siblings still go', async () => {
    const live = await anchor('breaker-live');
    const stale = await put(receiptKeyFor(live.id, randomUUID()), 5 * HOUR);
    const goneKeys: string[] = [];
    for (let i = 0; i < 21; i += 1) goneKeys.push(await put(receiptKeyFor(randomUUID(), randomUUID()), 30 * DAY));
    const errors: string[] = [];
    const reported: string[] = [];
    const result = await sweep({
      logger: { warn: () => undefined, error: (_obj: unknown, msg?: string) => { errors.push(String(msg)); } } as never,
      report: (error) => { reported.push(error.message); },
    });
    expect(result).toMatchObject({ deleted: 1, held: 21, failed: 0 });
    expect(errors).toHaveLength(1);
    expect(reported).toHaveLength(1);
    expect(await exists(stale)).toBe(false);
    for (const key of goneKeys) expect(await exists(key)).toBe(true);
  });

  it('circuit breaker: more than half of the examined folders without a row also holds everything back', async () => {
    const live = await anchor('half-live');
    const goneA = await put(receiptKeyFor(randomUUID(), randomUUID()), 30 * DAY);
    const goneB = await put(receiptKeyFor(randomUUID(), randomUUID()), 30 * DAY);
    expect(await sweep()).toMatchObject({ deleted: 0, held: 2 });
    expect(await exists(goneA)).toBe(true);
    expect(await exists(goneB)).toBe(true);
    expect(await exists(live.receiptKey)).toBe(true);
  });

  it('never touches a neighbouring folder: id X must not delete X1/ nor another registration', async () => {
    await anchor('neighbour-anchor');
    const sibling = await anchor('neighbour-live');
    const gone = randomUUID();
    const goneKey = await put(receiptKeyFor(gone, randomUUID()), 30 * DAY);
    const neighbour = await put(`${PAYMENT_RECEIPT_PREFIX}${gone}1/${randomUUID()}`, 30 * DAY);
    const spy = spyStorage(world.storage);
    const result = await sweep({ storage: spy });
    expect(result).toMatchObject({ failed: 0, held: 0 });
    expect(result.skipped).toBeGreaterThanOrEqual(1);
    expect(spy.deleted).toEqual([goneKey]);
    expect(spy.deleted.every((key) => key.startsWith(`${PAYMENT_RECEIPT_PREFIX}${gone}/`))).toBe(true);
    expect(await exists(neighbour)).toBe(true);
    expect(await exists(sibling.receiptKey)).toBe(true);
    expect((await world.columns(sibling.id)).receiptKey).toBe(sibling.receiptKey);
  });

  it('counts a storage failure, leaves registration state untouched, and the next run finishes the job', async () => {
    const row = await anchor('orphan-fail');
    const stale = await put(receiptKeyFor(row.id, randomUUID()), 3 * HOUR);
    const before = await world.prisma.registration.findUniqueOrThrow({ where: { id: row.id } });
    const failed = await sweep({ storage: spyStorage(world.storage, () => true) });
    expect(failed.failed).toBeGreaterThanOrEqual(1);
    expect(await exists(stale)).toBe(true);
    expect(await world.prisma.registration.findUniqueOrThrow({ where: { id: row.id } })).toEqual(before);
    expect(await sweep()).toMatchObject({ failed: 0 });
    expect(await exists(stale)).toBe(false);
    expect(await exists(row.receiptKey)).toBe(true);
  });

  it('a listing failure and a DB failure are counted failures, not crashes, and delete nothing', async () => {
    const storage = { list: async () => { throw new Error('private bucket not configured'); }, delete: async () => undefined };
    expect(await sweep({ storage })).toMatchObject({ deleted: 0, failed: 1 });
    const row = await anchor('db-fail');
    const stale = await put(receiptKeyFor(row.id, randomUUID()), 3 * HOUR);
    const prisma = { registration: { findMany: async () => { throw new Error('connection lost'); } } } as never;
    expect(await sweep({ prisma })).toMatchObject({ deleted: 0, failed: 1 });
    expect(await exists(stale)).toBe(true);
  });

  it('pages with a cursor, never skips a folder, and handles keys with no folder in between', async () => {
    const rows = [await anchor('page-1'), await anchor('page-2'), await anchor('page-3')];
    const stales: string[] = [];
    for (const row of rows) for (let i = 0; i < 2; i += 1) stales.push(await put(receiptKeyFor(row.id, randomUUID()), 3 * HOUR));
    await put(`${PAYMENT_RECEIPT_PREFIX}loose-file`, 3 * HOUR);
    await put(`${PAYMENT_RECEIPT_PREFIX}aaa-loose/x`, 3 * HOUR);
    let next: string | undefined;
    let runs = 0;
    do {
      const result = await sweep({ pageSize: 3, startAfter: next });
      expect(result.failed).toBe(0);
      next = result.next;
      runs += 1;
    } while (next && runs < 50);
    expect(runs).toBeGreaterThan(1);
    for (const key of stales) expect(await exists(key)).toBe(false);
    for (const row of rows) expect(await exists(row.receiptKey)).toBe(true);
    expect(await exists(`${PAYMENT_RECEIPT_PREFIX}loose-file`)).toBe(true);
  });
});
