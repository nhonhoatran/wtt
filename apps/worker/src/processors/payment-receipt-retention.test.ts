import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { receiptKeyFor } from '@kamito/shared/media';
import type { LocalObjectStorage } from '@kamito/shared/object-storage';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupExpiredReceipts } from './payment-receipt-retention.js';
import { ReceiptTestWorld } from './payment-receipt-test-world.js';

const NOW = new Date('2031-06-15T10:00:00Z');
const logger = pino({ level: 'silent' });
const world = new ReceiptTestWorld(NOW);

/** Real pino logger that records warnings so a test can count and inspect them. */
function recordingLogger() {
  const warnings: { obj: Record<string, unknown>; msg: string }[] = [];
  const stream = new Writable({ write(chunk, _enc, cb) { const { msg, ...obj } = JSON.parse(String(chunk)); warnings.push({ obj, msg }); cb(); } });
  return { warnings, logger: pino({ level: 'warn', base: null, timestamp: false }, stream) };
}

/** Storage wrapper that records every delete so a test can tell whether a given key was touched again. */
function spyStorage(inner: LocalObjectStorage, before?: (key: string) => Promise<void>) {
  const deleted: string[] = [];
  return {
    deleted,
    delete: async (key: string) => { deleted.push(key); await before?.(key); await inner.delete(key); },
  };
}
const cleared = { receiptKey: null, receiptMime: null, receiptUploadedAt: null };
const receiptRow = (...args: Parameters<ReceiptTestWorld['receiptRow']>) => world.receiptRow(...args);
const columns = (id: string) => world.columns(id);

describe('cleanupExpiredReceipts (real Postgres, local storage)', () => {
  beforeAll(() => world.setup(), 60_000);
  afterAll(() => world.teardown());

  it('removes the object and clears the columns 30+ days after the event; keeps younger ones; second run is a no-op', async () => {
    const old = await receiptRow('old', 31);
    const young = await receiptRow('young', 29);
    const missing = await receiptRow('missing', 40, { writeObject: false });

    const result = await cleanupExpiredReceipts({ prisma: world.prisma, storage: world.storage, logger, now: () => NOW });
    expect(result.failed).toBe(0);
    expect(result.cleared).toBeGreaterThanOrEqual(2);

    expect(await world.storage.stat(old.receiptKey)).toBeNull();
    expect(await columns(old.id)).toEqual(cleared);
    expect(await columns(missing.id)).toEqual(cleared);
    expect(await world.storage.stat(young.receiptKey)).not.toBeNull();
    expect((await columns(young.id)).receiptKey).toBe(young.receiptKey);

    // Scoped to this file's rows: other files share the database, so the global counter is not asserted.
    const second = spyStorage(world.storage);
    expect(await cleanupExpiredReceipts({ prisma: world.prisma, storage: second, logger, now: () => NOW })).toMatchObject({ failed: 0 });
    expect(second.deleted).not.toContain(old.receiptKey);
    expect(second.deleted).not.toContain(missing.receiptKey);
    expect(second.deleted).not.toContain(young.receiptKey);
  });

  it('counts a storage failure and keeps the columns so the next run retries', async () => {
    const row = await receiptRow('broken', 45);
    const second = await receiptRow('broken2', 46);
    const broken = { delete: async (key: string) => { throw new Error(`private bucket not configured for ${key}`); } } as unknown as LocalObjectStorage;
    const log = recordingLogger();
    const result = await cleanupExpiredReceipts({ prisma: world.prisma, storage: broken, logger: log.logger, now: () => NOW });
    expect(result.failed).toBeGreaterThanOrEqual(2);
    // One summary, not one line per row; the reason is visible but the key is not.
    const summaries = log.warnings.filter(({ msg }) => msg === 'payment receipt cleanup failed');
    expect(summaries).toHaveLength(1);
    expect(summaries[0]!.obj).toMatchObject({ failed: result.failed });
    const logged = JSON.stringify(summaries[0]!.obj);
    expect(logged).toContain('private bucket not configured');
    expect(logged).not.toContain(row.receiptKey);
    expect(logged).not.toContain(second.receiptKey);
    expect((await columns(row.id)).receiptKey).toBe(row.receiptKey);
    expect((await columns(second.id)).receiptKey).toBe(second.receiptKey);
    expect(await cleanupExpiredReceipts({ prisma: world.prisma, storage: world.storage, logger, now: () => NOW })).toMatchObject({ failed: 0 });
    expect(await columns(row.id)).toEqual(cleared);
  });

  it('only touches keys under the payment receipt prefix: any other key is skipped, counted and logged by id', async () => {
    const stranger = 'private/imports/workbook.xlsx';
    await world.storage.put(stranger, Buffer.from('not a receipt'));
    const row = await receiptRow('foreign', 50, { keyOverride: stranger, writeObject: false });
    const log = recordingLogger();
    const spy = spyStorage(world.storage);
    const result = await cleanupExpiredReceipts({ prisma: world.prisma, storage: spy, logger: log.logger, now: () => NOW });
    expect(result.skipped).toBeGreaterThanOrEqual(1);
    expect(spy.deleted).not.toContain(stranger);
    expect(await world.storage.stat(stranger)).not.toBeNull();
    expect((await columns(row.id)).receiptKey).toBe(stranger);
    const lines = log.warnings.filter(({ obj }) => obj.id === row.id);
    expect(lines).toHaveLength(1);
    expect(JSON.stringify(lines[0]!.obj)).not.toContain(stranger);
    await world.storage.delete(stranger);
  });

  it('does not clear columns when the key changed between the select and the clear (compare-and-set)', async () => {
    const row = await receiptRow('cas', 60);
    const replacement = receiptKeyFor(row.id, randomUUID());
    const spy = spyStorage(world.storage, async (key) => {
      if (key === row.receiptKey) {
        await world.prisma.registration.update({ where: { id: row.id }, data: { receiptKey: replacement } });
      }
    });
    await cleanupExpiredReceipts({ prisma: world.prisma, storage: spy, logger, now: () => NOW });
    expect(spy.deleted).toContain(row.receiptKey);
    expect(await columns(row.id)).toMatchObject({ receiptKey: replacement, receiptMime: 'image/png' });
  });
});
