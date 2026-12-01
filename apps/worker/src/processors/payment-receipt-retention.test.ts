import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createPrismaClient, type PrismaClient } from '@kamito/db';
import { receiptKeyFor } from '@kamito/shared/media';
import { LocalObjectStorage } from '@kamito/shared/object-storage';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupExpiredReceipts } from './payment-receipt-retention.js';

/** Fails (never skips) unless the target is a confirmed local *_test database. */
function assertTestDatabase(env: NodeJS.ProcessEnv): void {
  let url: URL;
  try { url = new URL(env.DATABASE_URL ?? ''); } catch { throw new Error('receipt retention tests require a valid DATABASE_URL'); }
  const target = `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || !/^\/[a-z][a-z0-9_]*_test$/.test(url.pathname)
    || env.MIGRATE_CONFIRM_TARGET !== target
    || env.APP_ENV !== 'test') {
    throw new Error('receipt retention tests require a confirmed local *_test database (MIGRATE_CONFIRM_TARGET, APP_ENV=test)');
  }
}

const run = Date.now().toString(36) + randomUUID().slice(0, 6);
const day = 86_400_000;
const NOW = new Date('2031-06-15T10:00:00Z');
const logger = pino({ level: 'silent' });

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
const userIds: string[] = [];
const playerIds: string[] = [];
const eventIds: string[] = [];
let dir: string;
let storage: LocalObjectStorage;
let prisma: PrismaClient;
let base: { tierId: string; eventTypeId: string; disciplineId: string; matchFormatId: string };

/** An event that ended `endedDaysAgo` days before NOW, with one fee registration holding a receipt. */
async function receiptRow(label: string, endedDaysAgo: number, { writeObject = true, keyOverride }: { writeObject?: boolean; keyOverride?: string } = {}) {
  const end = new Date(NOW.getTime() - endedDaysAgo * day);
  const event = await prisma.event.create({
    data: { slug: `rt-${run}-${label}`, name: `Retention ${label}`, eventTypeId: base.eventTypeId, startDate: new Date(end.getTime() - 2 * day), endDate: end, timezone: 'Asia/Ho_Chi_Minh' },
  });
  eventIds.push(event.id);
  const sub = await prisma.subEvent.create({ data: { eventId: event.id, disciplineId: base.disciplineId, format: 'KNOCKOUT', matchFormatId: base.matchFormatId, code: 'MS' } });
  const registrantId = randomUUID();
  await prisma.publicUser.create({ data: { id: registrantId, email: `rt-${run}-${label}@example.test`, name: 'Retention', emailVerified: true, privacyAcceptedAt: new Date() } });
  userIds.push(registrantId);
  const player = await prisma.player.create({
    data: { code: `RT-${run}-${label}`, slug: `rt-${run}-${label}`, fullName: `Player ${label}`, gender: 'MALE', countryCode: 'VN', normalizedName: `player ${label}` },
  });
  playerIds.push(player.id);
  const id = randomUUID();
  const receiptKey = keyOverride ?? receiptKeyFor(id, randomUUID());
  if (writeObject) await storage.put(receiptKey, Buffer.from('receipt'));
  await prisma.registration.create({
    data: {
      id, registrantId, subEventId: sub.id, playerAId: player.id, locale: 'vi', feeVnd: 100_000,
      paymentCode: `KMT${randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`, paymentDueAt: NOW,
      receiptKey, receiptMime: 'image/png', receiptUploadedAt: NOW,
    },
  });
  return { id, receiptKey };
}

const columns = (id: string) => prisma.registration.findUniqueOrThrow({ where: { id }, select: { receiptKey: true, receiptMime: true, receiptUploadedAt: true } });
const cleared = { receiptKey: null, receiptMime: null, receiptUploadedAt: null };

describe('cleanupExpiredReceipts (real Postgres, local storage)', () => {
  beforeAll(async () => {
    assertTestDatabase(process.env);
    prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL as string });
    dir = await mkdtemp(path.join(tmpdir(), 'kamito-receipts-'));
    storage = new LocalObjectStorage(dir);
    const tier = await prisma.tier.create({ data: { code: `rt-t-${run}`, name: 'T', colorHex: '#000000' } });
    const eventType = await prisma.eventType.create({ data: { code: `rt-et-${run}`, name: 'ET', tierId: tier.id } });
    const discipline = await prisma.discipline.create({ data: { code: `rt-d-${run}`, name: 'D', competitorKind: 'SINGLES', genderRule: 'OPEN' } });
    const matchFormat = await prisma.matchFormat.create({ data: { name: `rt-mf-${run}`, bestOf: 3, pointsPerGame: 21, winBy: 2, estimatedMinutes: 30 } });
    base = { tierId: tier.id, eventTypeId: eventType.id, disciplineId: discipline.id, matchFormatId: matchFormat.id };
  });

  afterAll(async () => {
    await prisma.publicUser.deleteMany({ where: { id: { in: userIds } } });
    await prisma.player.deleteMany({ where: { id: { in: playerIds } } });
    await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
    if (base) {
      await prisma.eventType.deleteMany({ where: { id: base.eventTypeId } });
      await prisma.tier.deleteMany({ where: { id: base.tierId } });
      await prisma.discipline.deleteMany({ where: { id: base.disciplineId } });
      await prisma.matchFormat.deleteMany({ where: { id: base.matchFormatId } });
    }
    if (dir) await rm(dir, { recursive: true, force: true });
    await prisma.$disconnect();
  });

  it('removes the object and clears the columns 30+ days after the event; keeps younger ones; second run is a no-op', async () => {
    const old = await receiptRow('old', 31);
    const young = await receiptRow('young', 29);
    const missing = await receiptRow('missing', 40, { writeObject: false });

    const result = await cleanupExpiredReceipts({ prisma, storage, logger, now: () => NOW });
    expect(result.failed).toBe(0);
    expect(result.cleared).toBeGreaterThanOrEqual(2);

    expect(await storage.stat(old.receiptKey)).toBeNull();
    expect(await columns(old.id)).toEqual(cleared);
    expect(await columns(missing.id)).toEqual(cleared);
    expect(await storage.stat(young.receiptKey)).not.toBeNull();
    expect((await columns(young.id)).receiptKey).toBe(young.receiptKey);

    // Scoped to this file's rows: other files share the database, so the global counter is not asserted.
    const second = spyStorage(storage);
    expect(await cleanupExpiredReceipts({ prisma, storage: second, logger, now: () => NOW })).toMatchObject({ failed: 0 });
    expect(second.deleted).not.toContain(old.receiptKey);
    expect(second.deleted).not.toContain(missing.receiptKey);
    expect(second.deleted).not.toContain(young.receiptKey);
  });

  it('counts a storage failure and keeps the columns so the next run retries', async () => {
    const row = await receiptRow('broken', 45);
    const second = await receiptRow('broken2', 46);
    const broken = { delete: async (key: string) => { throw new Error(`private bucket not configured for ${key}`); } } as unknown as LocalObjectStorage;
    const log = recordingLogger();
    const result = await cleanupExpiredReceipts({ prisma, storage: broken, logger: log.logger, now: () => NOW });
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
    expect(await cleanupExpiredReceipts({ prisma, storage, logger, now: () => NOW })).toMatchObject({ failed: 0 });
    expect(await columns(row.id)).toEqual(cleared);
  });

  it('only touches keys under the payment receipt prefix: any other key is skipped, counted and logged by id', async () => {
    const stranger = 'private/imports/workbook.xlsx';
    await storage.put(stranger, Buffer.from('not a receipt'));
    const row = await receiptRow('foreign', 50, { keyOverride: stranger, writeObject: false });
    const log = recordingLogger();
    const spy = spyStorage(storage);
    const result = await cleanupExpiredReceipts({ prisma, storage: spy, logger: log.logger, now: () => NOW });
    expect(result.skipped).toBeGreaterThanOrEqual(1);
    expect(spy.deleted).not.toContain(stranger);
    expect(await storage.stat(stranger)).not.toBeNull();
    expect((await columns(row.id)).receiptKey).toBe(stranger);
    const lines = log.warnings.filter(({ obj }) => obj.id === row.id);
    expect(lines).toHaveLength(1);
    expect(JSON.stringify(lines[0]!.obj)).not.toContain(stranger);
    await storage.delete(stranger);
  });

  it('does not clear columns when the key changed between the select and the clear (compare-and-set)', async () => {
    const row = await receiptRow('cas', 60);
    const replacement = receiptKeyFor(row.id, randomUUID());
    const spy = spyStorage(storage, async (key) => {
      if (key === row.receiptKey) {
        await prisma.registration.update({ where: { id: row.id }, data: { receiptKey: replacement } });
      }
    });
    await cleanupExpiredReceipts({ prisma, storage: spy, logger, now: () => NOW });
    expect(spy.deleted).toContain(row.receiptKey);
    expect(await columns(row.id)).toMatchObject({ receiptKey: replacement, receiptMime: 'image/png' });
  });
});
