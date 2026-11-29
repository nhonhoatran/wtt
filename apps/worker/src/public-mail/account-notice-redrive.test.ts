import { randomUUID } from 'node:crypto';
import { createPrismaClient, type PrismaClient } from '@kamito/db';
import { accountNoticeJobOptions, type AccountNoticeJob } from '@kamito/shared';
import { Queue, Worker } from 'bullmq';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { redriveUnsentAccountNotices } from './account-notice-redrive.js';

/** Fails (never skips) unless the target is a confirmed local *_test database. */
function assertTestDatabase(env: NodeJS.ProcessEnv): void {
  let url: URL;
  try { url = new URL(env.DATABASE_URL ?? ''); } catch { throw new Error('redrive tests require a valid DATABASE_URL'); }
  const target = `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || !/^\/[a-z][a-z0-9_]*_test$/.test(url.pathname)
    || env.MIGRATE_CONFIRM_TARGET !== target
    || env.APP_ENV !== 'test') {
    throw new Error('redrive tests require a confirmed local *_test database (MIGRATE_CONFIRM_TARGET, APP_ENV=test)');
  }
}

const run = Date.now().toString(36) + randomUUID().slice(0, 6);
const minute = 60_000;
const day = 24 * 60 * minute;
const logger = pino({ level: 'silent' });
const userIds: string[] = [];
const playerIds: string[] = [];
let prisma: PrismaClient;
let queue: Queue<AccountNoticeJob>;
let catalog: { tierId: string; eventTypeId: string; eventId: string; disciplineId: string; matchFormatId: string; subEventId: string };

async function user(label: string) {
  const id = randomUUID();
  await prisma.publicUser.create({ data: { id, email: `redrive-${run}-${label}@example.test`, name: 'Redrive', emailVerified: true, privacyAcceptedAt: new Date() } });
  userIds.push(id);
  return id;
}

async function player(label: string) {
  const row = await prisma.player.create({
    data: { code: `RD-${run}-${label}`, slug: `rd-${run}-${label}`, fullName: `Player ${label}`, gender: 'MALE', countryCode: 'VN', normalizedName: `player ${label}` },
  });
  playerIds.push(row.id);
  return row.id;
}

interface Decided { status?: 'APPROVED' | 'REJECTED' | 'REVOKED' | 'CANCELLED'; ageMs: number; notified?: boolean }

async function claim(label: string, { status = 'APPROVED', ageMs, notified }: Decided) {
  const when = new Date(Date.now() - ageMs);
  const row = await prisma.playerClaim.create({
    data: { publicUserId: await user(label), kind: 'CLAIM_EXISTING', playerId: await player(label), status: status as 'APPROVED', locale: 'vi', reviewedAt: when, notifiedAt: notified ? when : null },
  });
  return row.id;
}

async function registration(label: string, { status = 'APPROVED', ageMs, notified }: Decided) {
  const when = new Date(Date.now() - ageMs);
  const row = await prisma.registration.create({
    data: {
      registrantId: await user(label), subEventId: catalog.subEventId, playerAId: await player(label),
      status: status as 'APPROVED', locale: 'vi', reviewedAt: when, notifiedAt: notified ? when : null,
    },
  });
  return row.id;
}

const jobId = (kind: 'CLAIM' | 'REGISTRATION', id: string) => accountNoticeJobOptions(kind, id).jobId;

describe('redriveUnsentAccountNotices (real Postgres + real Redis)', () => {
  beforeAll(async () => {
    assertTestDatabase(process.env);
    prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL as string });
    // A private queue name keeps these jobs away from any real public-mail worker.
    queue = new Queue<AccountNoticeJob>(`public-mail-redrive-${run}`, { connection: { url: process.env.REDIS_URL }, prefix: process.env.QUEUE_PREFIX });
    const tier = await prisma.tier.create({ data: { code: `rd-t-${run}`, name: 'T', colorHex: '#000000' } });
    const eventType = await prisma.eventType.create({ data: { code: `rd-et-${run}`, name: 'ET', tierId: tier.id } });
    const event = await prisma.event.create({
      data: { slug: `rd-ev-${run}`, name: 'Redrive', eventTypeId: eventType.id, startDate: new Date('2030-01-10'), endDate: new Date('2030-01-12'), timezone: 'Asia/Ho_Chi_Minh' },
    });
    const discipline = await prisma.discipline.create({ data: { code: `rd-d-${run}`, name: 'D', competitorKind: 'SINGLES', genderRule: 'OPEN' } });
    const matchFormat = await prisma.matchFormat.create({ data: { name: `rd-mf-${run}`, bestOf: 3, pointsPerGame: 21, winBy: 2, estimatedMinutes: 30 } });
    const sub = await prisma.subEvent.create({ data: { eventId: event.id, disciplineId: discipline.id, format: 'KNOCKOUT', matchFormatId: matchFormat.id, code: 'MS' } });
    catalog = { tierId: tier.id, eventTypeId: eventType.id, eventId: event.id, disciplineId: discipline.id, matchFormatId: matchFormat.id, subEventId: sub.id };
  });

  afterAll(async () => {
    if (queue) {
      await queue.obliterate({ force: true });
      await queue.close();
    }
    await prisma.publicUser.deleteMany({ where: { id: { in: userIds } } });
    await prisma.player.deleteMany({ where: { id: { in: playerIds } } });
    if (catalog) {
      await prisma.event.deleteMany({ where: { id: catalog.eventId } });
      await prisma.eventType.deleteMany({ where: { id: catalog.eventTypeId } });
      await prisma.tier.deleteMany({ where: { id: catalog.tierId } });
      await prisma.discipline.deleteMany({ where: { id: catalog.disciplineId } });
      await prisma.matchFormat.deleteMany({ where: { id: catalog.matchFormatId } });
    }
    await prisma.$disconnect();
  });

  it('re-queues only decided, unsent rows inside the 10 min to 7 day window, ids only, replacing a failed job of the same id', async () => {
    const lost = await claim('lost', { ageMs: 20 * minute });
    const rejected = await claim('rejected', { status: 'REJECTED', ageMs: 2 * day });
    const stuck = await claim('stuck', { ageMs: 30 * minute });
    const lostRegistration = await registration('lostreg', { ageMs: 40 * minute });
    const tooFresh = await claim('fresh', { ageMs: 2 * minute });
    const tooOld = await claim('old', { ageMs: 8 * day });
    const sent = await claim('sent', { ageMs: 20 * minute, notified: true });
    const revoked = await claim('revoked', { status: 'REVOKED', ageMs: 20 * minute });
    const cancelled = await registration('cancelled', { status: 'CANCELLED', ageMs: 20 * minute });

    // A job that exhausted its retries stays in Redis under the fixed id and would dedupe a plain add.
    await queue.add('send-account-notice', { kind: 'CLAIM', id: stuck }, { ...accountNoticeJobOptions('CLAIM', stuck), attempts: 1 });
    const failed = new Promise<void>((resolve) => {
      const worker = new Worker(queue.name, async () => { throw new Error('smtp down'); }, { connection: { url: process.env.REDIS_URL }, prefix: process.env.QUEUE_PREFIX });
      worker.on('failed', () => { void worker.close().then(() => resolve()); });
    });
    await failed;
    expect(await (await queue.getJob(jobId('CLAIM', stuck)))!.isFailed()).toBe(true);

    const result = await redriveUnsentAccountNotices(prisma, queue, logger);
    expect(result.failed).toBe(0);
    expect(result.requeued).toBeGreaterThanOrEqual(4);

    for (const [kind, id] of [['CLAIM', lost], ['CLAIM', rejected], ['CLAIM', stuck], ['REGISTRATION', lostRegistration]] as const) {
      const job = await queue.getJob(jobId(kind, id));
      expect(job, `${kind} ${id}`).toBeDefined();
      expect(await job!.getState()).toBe('waiting');
      expect(job!.data).toEqual({ kind, id });
    }
    for (const [kind, id] of [['CLAIM', tooFresh], ['CLAIM', tooOld], ['CLAIM', sent], ['CLAIM', revoked], ['REGISTRATION', cancelled]] as const) {
      expect(await queue.getJob(jobId(kind, id)), `${kind} ${id}`).toBeUndefined();
    }

    // A second pass over a still-waiting job neither duplicates nor fails.
    const again = await redriveUnsentAccountNotices(prisma, queue, logger);
    expect(again.failed).toBe(0);
    expect((await queue.getJobs(['waiting'])).filter((job) => job.id === jobId('CLAIM', lost))).toHaveLength(1);
  }, 30_000);
});
