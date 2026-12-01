import { randomUUID } from 'node:crypto';
import { createPrismaClient, type PrismaClient } from '@kamito/db';
import { accountNoticeJobOptions, type AccountNoticeJob } from '@kamito/shared';
import { Queue } from 'bullmq';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sendAccountNotice, type AccountNoticeDeps } from './account-notice-processor.js';
import { redriveUnsentAccountNotices } from './account-notice-redrive.js';

/** Fails (never skips) unless the target is a confirmed local *_test database. */
function assertTestDatabase(env: NodeJS.ProcessEnv): void {
  let url: URL;
  try { url = new URL(env.DATABASE_URL ?? ''); } catch { throw new Error('expiry notice tests require a valid DATABASE_URL'); }
  const target = `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || !/^\/[a-z][a-z0-9_]*_test$/.test(url.pathname)
    || env.MIGRATE_CONFIRM_TARGET !== target
    || env.APP_ENV !== 'test') {
    throw new Error('expiry notice tests require a confirmed local *_test database (MIGRATE_CONFIRM_TARGET, APP_ENV=test)');
  }
}

const run = Date.now().toString(36) + randomUUID().slice(0, 6);
const minute = 60_000;
const logger = pino({ level: 'silent' });
const userIds: string[] = [];
const playerIds: string[] = [];
let prisma: PrismaClient;
let queue: Queue<AccountNoticeJob>;
let deps: AccountNoticeDeps;
const sent: { to: string; subject: string; text: string; html: string }[] = [];
let catalog: { tierId: string; eventTypeId: string; eventId: string; disciplineId: string; matchFormatId: string; subEventId: string };

interface Spec {
  status: 'REJECTED' | 'CANCELLED';
  cancelReason?: 'REGISTRANT' | 'PAYMENT_EXPIRED';
  paid?: boolean;
  refunded?: boolean;
  locale?: 'vi' | 'en';
  ageMs?: number;
}

async function registration(label: string, { status, cancelReason, paid = false, refunded = false, locale = 'vi', ageMs = 20 * minute }: Spec) {
  const registrantId = randomUUID();
  const email = `exn-${run}-${label}@example.test`;
  await prisma.publicUser.create({ data: { id: registrantId, email, name: 'Notice', emailVerified: true, privacyAcceptedAt: new Date() } });
  userIds.push(registrantId);
  const player = await prisma.player.create({
    data: { code: `EN-${run}-${label}`, slug: `en-${run}-${label}`, fullName: `Player ${label}`, gender: 'MALE', countryCode: 'VN', normalizedName: `player ${label}` },
  });
  playerIds.push(player.id);
  const when = new Date(Date.now() - ageMs);
  const fee = paid || cancelReason === 'PAYMENT_EXPIRED';
  const row = await prisma.registration.create({
    data: {
      registrantId, subEventId: catalog.subEventId, playerAId: player.id, status, locale,
      ...(status === 'REJECTED' ? { reviewedAt: when } : { cancelledAt: when, cancelReason }),
      ...(fee ? { feeVnd: 100_000, paymentCode: `KMT${randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`, paymentDueAt: when } : {}),
      ...(paid ? { paidAt: when, paidById: 'admin-1' } : {}),
      ...(refunded ? { refundedAt: when, refundedById: 'admin-1' } : {}),
    },
  });
  return { id: row.id, email };
}

describe('account notices for expired and paid-rejected registrations (real Postgres + real Redis)', () => {
  beforeAll(async () => {
    assertTestDatabase(process.env);
    prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL as string });
    deps = {
      prisma,
      sendMail: async (message) => { sent.push({ to: message.to, subject: message.subject, text: message.text ?? '', html: message.html ?? '' }); },
      siteUrl: 'https://site.test',
      from: 'noreply@site.test',
      logger,
    };
    queue = new Queue<AccountNoticeJob>(`public-mail-expiry-notice-${run}`, { connection: { url: process.env.REDIS_URL }, prefix: process.env.QUEUE_PREFIX });
    const tier = await prisma.tier.create({ data: { code: `en-t-${run}`, name: 'T', colorHex: '#000000' } });
    const eventType = await prisma.eventType.create({ data: { code: `en-et-${run}`, name: 'ET', tierId: tier.id } });
    const event = await prisma.event.create({
      data: { slug: `en-ev-${run}`, name: 'Notice', eventTypeId: eventType.id, startDate: new Date('2030-01-10'), endDate: new Date('2030-01-12'), timezone: 'Asia/Ho_Chi_Minh' },
    });
    const discipline = await prisma.discipline.create({ data: { code: `en-d-${run}`, name: 'D', competitorKind: 'SINGLES', genderRule: 'OPEN' } });
    const matchFormat = await prisma.matchFormat.create({ data: { name: `en-mf-${run}`, bestOf: 3, pointsPerGame: 21, winBy: 2, estimatedMinutes: 30 } });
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

  it('mails an expired registration with the expiry subject and sets notifiedAt', async () => {
    const { id, email } = await registration('expired', { status: 'CANCELLED', cancelReason: 'PAYMENT_EXPIRED' });
    expect(await sendAccountNotice(deps, { kind: 'REGISTRATION', id })).toBe('sent');
    const mail = sent.find((message) => message.to === email);
    expect(mail?.subject).toBe('Đăng ký thi đấu đã hủy vì hết hạn chuyển khoản');
    expect(mail?.text).toContain('Ban tổ chức chưa nhận được lệ phí đúng hạn');
    expect(mail?.text).toContain('Nếu bạn đã chuyển khoản, hãy liên hệ ban tổ chức.');
    expect((await prisma.registration.findUniqueOrThrow({ where: { id } })).notifiedAt).not.toBeNull();
  });

  it('mails an expired registration in English with the contact sentence', async () => {
    const { id, email } = await registration('expiredEn', { status: 'CANCELLED', cancelReason: 'PAYMENT_EXPIRED', locale: 'en' });
    expect(await sendAccountNotice(deps, { kind: 'REGISTRATION', id })).toBe('sent');
    const mail = sent.find((message) => message.to === email);
    expect(mail?.subject).toBe('Your tournament registration was cancelled because the fee was not received in time');
    expect(mail?.text).toContain('If you already paid, please contact the organisers.');
  });

  it('never mails a visitor-cancelled registration', async () => {
    const { id, email } = await registration('own', { status: 'CANCELLED', cancelReason: 'REGISTRANT' });
    expect(await sendAccountNotice(deps, { kind: 'REGISTRATION', id })).toBe('skipped-stale');
    expect(sent.some((message) => message.to === email)).toBe(false);
  });

  it('adds the fixed refund line to a rejection only when the row was paid', async () => {
    const paid = await registration('rejpaid', { status: 'REJECTED', paid: true });
    const unpaid = await registration('rejunpaid', { status: 'REJECTED' });
    await sendAccountNotice(deps, { kind: 'REGISTRATION', id: paid.id });
    await sendAccountNotice(deps, { kind: 'REGISTRATION', id: unpaid.id });
    const paidMail = sent.find((message) => message.to === paid.email);
    const unpaidMail = sent.find((message) => message.to === unpaid.email);
    expect(paidMail?.text).toContain('Nếu bạn đã chuyển lệ phí, BTC sẽ liên hệ để hoàn tiền.');
    expect(paidMail?.html).toContain('hoàn tiền');
    expect(unpaidMail?.text).not.toContain('hoàn tiền');
    const en = await registration('rejpaidEn', { status: 'REJECTED', paid: true, locale: 'en' });
    await sendAccountNotice(deps, { kind: 'REGISTRATION', id: en.id });
    expect(sent.find((message) => message.to === en.email)?.text).toContain('If you paid the fee, the organisers will contact you about a refund.');
  });

  it('leaves out the refund line once the refund was already recorded', async () => {
    const refunded = await registration('rejrefunded', { status: 'REJECTED', paid: true, refunded: true });
    await sendAccountNotice(deps, { kind: 'REGISTRATION', id: refunded.id });
    const mail = sent.find((message) => message.to === refunded.email);
    expect(mail).toBeDefined();
    expect(mail?.text).not.toContain('hoàn tiền');
  });

  it('redrive picks an expired row cancelled 20 min ago, not one cancelled 5 min ago', async () => {
    const old = await registration('rdold', { status: 'CANCELLED', cancelReason: 'PAYMENT_EXPIRED', ageMs: 20 * minute });
    const fresh = await registration('rdnew', { status: 'CANCELLED', cancelReason: 'PAYMENT_EXPIRED', ageMs: 5 * minute });
    const own = await registration('rdown', { status: 'CANCELLED', cancelReason: 'REGISTRANT', ageMs: 20 * minute });
    const result = await redriveUnsentAccountNotices(prisma, queue, logger);
    expect(result.failed).toBe(0);
    expect((await queue.getJob(accountNoticeJobOptions('REGISTRATION', old.id).jobId))?.data).toEqual({ kind: 'REGISTRATION', id: old.id });
    expect(await queue.getJob(accountNoticeJobOptions('REGISTRATION', fresh.id).jobId)).toBeUndefined();
    expect(await queue.getJob(accountNoticeJobOptions('REGISTRATION', own.id).jobId)).toBeUndefined();
  });
});
