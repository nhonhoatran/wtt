import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createPrismaClient, type PrismaClient } from '@kamito/db';
import { receiptKeyFor } from '@kamito/shared/media';
import { LocalObjectStorage } from '@kamito/shared/object-storage';

const DAY = 86_400_000;

/** Fails (never skips) unless the target is a confirmed local *_test database. */
export function assertTestDatabase(env: NodeJS.ProcessEnv): void {
  let url: URL;
  try { url = new URL(env.DATABASE_URL ?? ''); } catch { throw new Error('receipt tests require a valid DATABASE_URL'); }
  const target = `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || !/^\/[a-z][a-z0-9_]*_test$/.test(url.pathname)
    || env.MIGRATE_CONFIRM_TARGET !== target
    || env.APP_ENV !== 'test') {
    throw new Error('receipt tests require a confirmed local *_test database (MIGRATE_CONFIRM_TARGET, APP_ENV=test)');
  }
}

/** Real Postgres (*_test only) plus a temp-dir local storage, with registrations that hold a receipt. */
export class ReceiptTestWorld {
  readonly run = Date.now().toString(36) + randomUUID().slice(0, 6);
  prisma!: PrismaClient;
  storage!: LocalObjectStorage;
  private dir = '';
  private readonly userIds: string[] = [];
  private readonly playerIds: string[] = [];
  private readonly eventIds: string[] = [];
  private base!: { tierId: string; eventTypeId: string; disciplineId: string; matchFormatId: string };

  constructor(private readonly now: Date) {}

  async setup(): Promise<void> {
    assertTestDatabase(process.env);
    const { run } = this;
    this.prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL as string });
    this.dir = await mkdtemp(path.join(tmpdir(), 'kamito-receipts-'));
    this.storage = new LocalObjectStorage(this.dir);
    const tier = await this.prisma.tier.create({ data: { code: `rt-t-${run}`, name: 'T', colorHex: '#000000' } });
    const eventType = await this.prisma.eventType.create({ data: { code: `rt-et-${run}`, name: 'ET', tierId: tier.id } });
    const discipline = await this.prisma.discipline.create({ data: { code: `rt-d-${run}`, name: 'D', competitorKind: 'SINGLES', genderRule: 'OPEN' } });
    const matchFormat = await this.prisma.matchFormat.create({ data: { name: `rt-mf-${run}`, bestOf: 3, pointsPerGame: 21, winBy: 2, estimatedMinutes: 30 } });
    this.base = { tierId: tier.id, eventTypeId: eventType.id, disciplineId: discipline.id, matchFormatId: matchFormat.id };
  }

  async teardown(): Promise<void> {
    if (!this.prisma) return;
    await this.prisma.publicUser.deleteMany({ where: { id: { in: this.userIds } } });
    await this.prisma.player.deleteMany({ where: { id: { in: this.playerIds } } });
    await this.prisma.event.deleteMany({ where: { id: { in: this.eventIds } } });
    if (this.base) {
      await this.prisma.eventType.deleteMany({ where: { id: this.base.eventTypeId } });
      await this.prisma.tier.deleteMany({ where: { id: this.base.tierId } });
      await this.prisma.discipline.deleteMany({ where: { id: this.base.disciplineId } });
      await this.prisma.matchFormat.deleteMany({ where: { id: this.base.matchFormatId } });
    }
    if (this.dir) await rm(this.dir, { recursive: true, force: true });
    await this.prisma.$disconnect();
  }

  /** An event that ended `endedDaysAgo` days before `now`, with one fee registration holding a receipt. */
  async receiptRow(label: string, endedDaysAgo: number, { writeObject = true, keyOverride }: { writeObject?: boolean; keyOverride?: string } = {}) {
    const { prisma, run, base, now } = this;
    const end = new Date(now.getTime() - endedDaysAgo * DAY);
    const event = await prisma.event.create({
      data: { slug: `rt-${run}-${label}`, name: `Retention ${label}`, eventTypeId: base.eventTypeId, startDate: new Date(end.getTime() - 2 * DAY), endDate: end, timezone: 'Asia/Ho_Chi_Minh' },
    });
    this.eventIds.push(event.id);
    const sub = await prisma.subEvent.create({ data: { eventId: event.id, disciplineId: base.disciplineId, format: 'KNOCKOUT', matchFormatId: base.matchFormatId, code: 'MS' } });
    const registrantId = randomUUID();
    await prisma.publicUser.create({ data: { id: registrantId, email: `rt-${run}-${label}@example.test`, name: 'Retention', emailVerified: true, privacyAcceptedAt: new Date() } });
    this.userIds.push(registrantId);
    const player = await prisma.player.create({
      data: { code: `RT-${run}-${label}`, slug: `rt-${run}-${label}`, fullName: `Player ${label}`, gender: 'MALE', countryCode: 'VN', normalizedName: `player ${label}` },
    });
    this.playerIds.push(player.id);
    const id = randomUUID();
    const receiptKey = keyOverride ?? receiptKeyFor(id, randomUUID());
    if (writeObject) await this.storage.put(receiptKey, Buffer.from('receipt'));
    await prisma.registration.create({
      data: {
        id, registrantId, subEventId: sub.id, playerAId: player.id, locale: 'vi', feeVnd: 100_000,
        paymentCode: `KMT${randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`, paymentDueAt: now,
        receiptKey, receiptMime: 'image/png', receiptUploadedAt: now,
      },
    });
    return { id, receiptKey };
  }

  columns(id: string): Promise<{ receiptKey: string | null; receiptMime: string | null; receiptUploadedAt: Date | null }> {
    return this.prisma.registration.findUniqueOrThrow({ where: { id }, select: { receiptKey: true, receiptMime: true, receiptUploadedAt: true } });
  }

  /** Sets an object's modified time (local storage only), to make it old or fresh. */
  async age(key: string, agoMs: number): Promise<void> {
    const when = new Date(this.now.getTime() - agoMs);
    await utimes(this.storage.resolvePath(key), when, when);
  }
}
