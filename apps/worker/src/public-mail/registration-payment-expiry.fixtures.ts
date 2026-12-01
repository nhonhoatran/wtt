import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createPrismaClient, type PrismaClient } from '@kamito/db';
import { accountNoticeJobOptions, type AccountNoticeJob } from '@kamito/shared';
import { receiptKeyFor } from '@kamito/shared/media';
import { LocalObjectStorage } from '@kamito/shared/object-storage';
import { Queue, type Job } from 'bullmq';
import { pino } from 'pino';

/** Fails (never skips) unless the target is a confirmed local *_test database. */
function assertTestDatabase(env: NodeJS.ProcessEnv): void {
  let url: URL;
  try { url = new URL(env.DATABASE_URL ?? ''); } catch { throw new Error('payment expiry tests require a valid DATABASE_URL'); }
  const target = `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || !/^\/[a-z][a-z0-9_]*_test$/.test(url.pathname)
    || env.MIGRATE_CONFIRM_TARGET !== target
    || env.APP_ENV !== 'test') {
    throw new Error('payment expiry tests require a confirmed local *_test database (MIGRATE_CONFIRM_TARGET, APP_ENV=test)');
  }
}

export const hour = 3_600_000;

const day = 24 * hour;

export interface RegistrationState {
  status: string;
  cancelReason: string | null;
  cancelledAt: Date | null;
  paidAt: Date | null;
  partnerFullName: string | null;
  partnerGender: string | null;
  partnerBirthDate: Date | null;
}

export interface RegistrationSpec {
  status?: 'PENDING' | 'CANCELLED';
  feeVnd?: number;
  dueMs?: number;
  paid?: boolean;
  receipt?: boolean;
  /** Typed doubles partner (P25a): playerBId stays NULL and gender + birth date are stored while PENDING. */
  partner?: boolean;
  subEventId?: string;
}

/**
 * Real Postgres + Redis fixture for the expiry sweep tests.
 */
export function createExpiryFixture() {
  const run = Date.now().toString(36) + randomUUID().slice(0, 6);
  const logger = pino({ level: 'silent' });
  const userIds: string[] = [];
  const playerIds: string[] = [];
  const registrationIds: string[] = [];
  const extraEventIds: string[] = [];
  let dir = '';
  const f = {} as {
    prisma: PrismaClient;
    queue: Queue<AccountNoticeJob>;
    storage: LocalObjectStorage;
    catalog: { tierId: string; eventTypeId: string; eventId: string; disciplineId: string; matchFormatId: string; subEventId: string };
  };

  async function setup(): Promise<void> {
    assertTestDatabase(process.env);
    f.prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL as string });
    dir = await mkdtemp(path.join(tmpdir(), 'kamito-expiry-receipts-'));
    f.storage = new LocalObjectStorage(dir);
    f.queue = new Queue<AccountNoticeJob>(`public-mail-expiry-${run}`, { connection: { url: process.env.REDIS_URL }, prefix: process.env.QUEUE_PREFIX });
    const { prisma } = f;
    const tier = await prisma.tier.create({ data: { code: `ex-t-${run}`, name: 'T', colorHex: '#000000' } });
    const eventType = await prisma.eventType.create({ data: { code: `ex-et-${run}`, name: 'ET', tierId: tier.id } });
    // Far-future event: the retention tests' fixed 2031 clock never touches these rows.
    const event = await prisma.event.create({
      data: { slug: `ex-ev-${run}`, name: 'Expiry', eventTypeId: eventType.id, startDate: new Date('2040-01-10'), endDate: new Date('2040-01-12'), timezone: 'Asia/Ho_Chi_Minh' },
    });
    const discipline = await prisma.discipline.create({ data: { code: `ex-d-${run}`, name: 'D', competitorKind: 'SINGLES', genderRule: 'OPEN' } });
    const matchFormat = await prisma.matchFormat.create({ data: { name: `ex-mf-${run}`, bestOf: 3, pointsPerGame: 21, winBy: 2, estimatedMinutes: 30 } });
    const sub = await prisma.subEvent.create({ data: { eventId: event.id, disciplineId: discipline.id, format: 'KNOCKOUT', matchFormatId: matchFormat.id, code: 'MS' } });
    f.catalog = { tierId: tier.id, eventTypeId: eventType.id, eventId: event.id, disciplineId: discipline.id, matchFormatId: matchFormat.id, subEventId: sub.id };
  }

  async function teardown(): Promise<void> {
    const { prisma, queue, catalog } = f;
    if (queue) {
      await queue.obliterate({ force: true });
      await queue.close();
    }
    if (prisma) {
      await prisma.auditLog.deleteMany({ where: { entity: 'Registration', entityId: { in: registrationIds } } });
      await prisma.publicUser.deleteMany({ where: { id: { in: userIds } } });
      await prisma.player.deleteMany({ where: { id: { in: playerIds } } });
      await prisma.event.deleteMany({ where: { id: { in: extraEventIds } } });
      if (catalog) {
        await prisma.event.deleteMany({ where: { id: catalog.eventId } });
        await prisma.eventType.deleteMany({ where: { id: catalog.eventTypeId } });
        await prisma.tier.deleteMany({ where: { id: catalog.tierId } });
        await prisma.discipline.deleteMany({ where: { id: catalog.disciplineId } });
        await prisma.matchFormat.deleteMany({ where: { id: catalog.matchFormatId } });
      }
      await prisma.$disconnect();
    }
    if (dir) await rm(dir, { recursive: true, force: true });
  }

  async function registration(label: string, { status = 'PENDING', feeVnd = 100_000, dueMs = -hour, paid = false, receipt = false, partner = false, subEventId = f.catalog.subEventId }: RegistrationSpec = {}) {
    const { prisma, storage } = f;
    const registrantId = randomUUID();
    await prisma.publicUser.create({ data: { id: registrantId, email: `expiry-${run}-${label}@example.test`, name: 'Expiry', emailVerified: true, privacyAcceptedAt: new Date() } });
    userIds.push(registrantId);
    const player = await prisma.player.create({
      data: { code: `EX-${run}-${label}`, slug: `ex-${run}-${label}`, fullName: `Player ${label}`, gender: 'MALE', countryCode: 'VN', normalizedName: `player ${label}` },
    });
    playerIds.push(player.id);
    const id = randomUUID();
    registrationIds.push(id);
    const receiptKey = receiptKeyFor(id, randomUUID());
    if (receipt) await storage.put(receiptKey, Buffer.from('receipt'));
    await prisma.registration.create({
      data: {
        id, registrantId, subEventId, playerAId: player.id, status, locale: 'vi', feeVnd,
        ...(feeVnd > 0 ? { paymentCode: `KMT${randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`, paymentDueAt: new Date(Date.now() + dueMs) } : {}),
        ...(partner ? { partnerFullName: 'Typed Partner', partnerGender: 'FEMALE' as const, partnerBirthDate: new Date('2011-03-09'), partnerClub: 'CLB' } : {}),
        ...(paid ? { paidAt: new Date(), paidById: 'admin-1' } : {}),
        ...(receipt ? { receiptKey, receiptMime: 'image/png', receiptUploadedAt: new Date() } : {}),
        ...(status === 'CANCELLED' ? { cancelledAt: new Date(), cancelReason: 'REGISTRANT' as const } : {}),
      },
    });
    return id;
  }

  /** A sub-event of a fresh event that ended `endedDaysAgo` days before today (UTC date). */
  async function endedSubEvent(label: string, endedDaysAgo: number) {
    const { prisma, catalog } = f;
    const end = new Date(Date.now() - endedDaysAgo * day);
    const event = await prisma.event.create({
      data: { slug: `ex-end-${run}-${label}`, name: `Ended ${label}`, eventTypeId: catalog.eventTypeId, startDate: new Date(end.getTime() - 2 * day), endDate: end, timezone: 'Asia/Ho_Chi_Minh' },
    });
    extraEventIds.push(event.id);
    const sub = await prisma.subEvent.create({ data: { eventId: event.id, disciplineId: catalog.disciplineId, format: 'KNOCKOUT', matchFormatId: catalog.matchFormatId, code: 'MS' } });
    return sub.id;
  }

  /** Resolves once a Registration UPDATE is blocked on a row lock (the sweep waiting behind the open confirm). */
  async function waitForRegistrationLockWait(): Promise<void> {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const [row] = await f.prisma.$queryRaw<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE 'UPDATE%Registration%'`;
      if ((row?.waiting ?? 0) > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error('the sweep never blocked on the row lock');
  }

  const state = (id: string): Promise<RegistrationState> => f.prisma.registration.findUniqueOrThrow({ where: { id }, select: { status: true, cancelReason: true, cancelledAt: true, paidAt: true, partnerFullName: true, partnerGender: true, partnerBirthDate: true } });
  const noticeJob = (id: string): Promise<Job<AccountNoticeJob> | undefined> => f.queue.getJob(accountNoticeJobOptions('REGISTRATION', id).jobId);
  const expireAudits = (id: string): Promise<number> => f.prisma.auditLog.count({ where: { entity: 'Registration', entityId: id, action: 'registration.expire' } });

  return { f, logger, setup, teardown, registration, endedSubEvent, waitForRegistrationLockWait, state, noticeJob, expireAudits };
}
