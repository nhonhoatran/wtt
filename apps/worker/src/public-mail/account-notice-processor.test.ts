import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { createPrismaClient, type PrismaClient } from '@kamito/db';
import { ACCOUNT_NOTICE_JOB, PUBLIC_MAIL_SEND_JOB } from '@kamito/shared';
import { UnrecoverableError } from 'bullmq';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { handlePublicMailJob, type PublicMailWorkerDeps } from '../public-mail-worker.js';
import { sendAccountNotice, type AccountNoticeDeps } from './account-notice-processor.js';
import { createPublicMailTransport } from './public-mail-transport.js';

const SITE_URL = 'https://site.test';
const BIRTH = '2010-05-04';
const PROPOSED_NAME = 'Tran Secret Proposed';
const PROPOSED_CLUB = 'Secret Club Hanoi';

/** Fails (never skips) unless the target is a confirmed local *_test database. */
function assertTestDatabase(env: NodeJS.ProcessEnv): void {
  let url: URL;
  try { url = new URL(env.DATABASE_URL ?? ''); } catch { throw new Error('account-notice tests require a valid DATABASE_URL'); }
  const target = `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || !/^\/[a-z][a-z0-9_]*_test$/.test(url.pathname)
    || env.MIGRATE_CONFIRM_TARGET !== target
    || env.APP_ENV !== 'test') {
    throw new Error('account-notice tests require a confirmed local *_test database (MIGRATE_CONFIRM_TARGET, APP_ENV=test)');
  }
}

const mailpitUrl = process.env.MAILPIT_API_URL ?? '';
const run = Date.now().toString(36) + randomUUID().slice(0, 6);
const userIds: string[] = [];
const playerIds: string[] = [];
let prisma: PrismaClient;
const logLines: string[] = [];
const logger = pino({ level: 'info' }, new Writable({ write(chunk, _enc, cb) { logLines.push(String(chunk)); cb(); } }));
let deps: AccountNoticeDeps;
let catalog: { tierId: string; eventTypeId: string; eventId: string; disciplineId: string; matchFormatId: string; subEventId: string; noNameSubEventId: string };

async function createUser(label: string, emailVerified = true) {
  const id = randomUUID();
  const email = `pnotice-${run}-${label}@example.test`;
  await prisma.publicUser.create({ data: { id, email, name: 'Account Name', emailVerified, privacyAcceptedAt: new Date() } });
  userIds.push(id);
  return { id, email };
}

async function createPlayer(label: string) {
  const player = await prisma.player.create({
    data: {
      code: `PN-${run}-${label}`, slug: `pn-${run}-${label}`, fullName: `Player ${label}`, gender: 'MALE', countryCode: 'VN', normalizedName: `player ${label}`,
    },
  });
  playerIds.push(player.id);
  return player.id;
}

async function createClaim(label: string, over: { status?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED'; locale?: string; note?: string; verified?: boolean; newProfile?: boolean } = {}) {
  const user = await createUser(label, over.verified ?? true);
  const status = over.status ?? 'APPROVED';
  const base = { publicUserId: user.id, status, locale: over.locale ?? 'vi', decisionNote: over.note };
  const claim = over.newProfile
    ? await prisma.playerClaim.create({
      data: {
        ...base, kind: 'NEW_PROFILE', proposedFullName: PROPOSED_NAME, proposedClub: PROPOSED_CLUB,
        ...(status === 'PENDING'
          ? { proposedGender: 'MALE', proposedBirthDate: new Date(`${BIRTH}T00:00:00.000Z`) }
          : status === 'REJECTED' ? {} : { playerId: await createPlayer(label) }),
      },
    })
    : await prisma.playerClaim.create({ data: { ...base, kind: 'CLAIM_EXISTING', playerId: await createPlayer(label) } });
  return { id: claim.id, user };
}

async function createRegistration(label: string, over: { status?: 'PENDING' | 'APPROVED' | 'REJECTED'; locale?: string; note?: string; subEventId?: string } = {}) {
  const user = await createUser(label);
  const registration = await prisma.registration.create({
    data: {
      registrantId: user.id, subEventId: over.subEventId ?? catalog.subEventId, playerAId: await createPlayer(label),
      status: over.status ?? 'APPROVED', locale: over.locale ?? 'vi', decisionNote: over.note,
    },
  });
  return { id: registration.id, user };
}

interface Full { Subject: string; Text: string; HTML: string }
async function messagesTo(email: string): Promise<Array<{ ID: string; Subject: string }>> {
  const res = await fetch(`${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
  expect(res.ok).toBe(true);
  return ((await res.json()) as { messages: Array<{ ID: string; Subject: string }> }).messages;
}
async function onlyMessage(email: string): Promise<Full> {
  const messages = await messagesTo(email);
  expect(messages).toHaveLength(1);
  return (await (await fetch(`${mailpitUrl}/api/v1/message/${messages[0]?.ID}`)).json()) as Full;
}

describe('sendAccountNotice (real Postgres + real Mailpit)', () => {
  beforeAll(async () => {
    assertTestDatabase(process.env);
    if (!mailpitUrl) throw new Error('MAILPIT_API_URL is required for account-notice tests');
    prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL as string });
    const transport = createPublicMailTransport({
      SMTP_HOST: process.env.SMTP_HOST ?? '127.0.0.1',
      SMTP_PORT: Number(process.env.SMTP_PORT ?? 1025),
      SMTP_SECURE: process.env.SMTP_SECURE === 'true',
      SMTP_USER: process.env.SMTP_USER,
      SMTP_PASSWORD: process.env.SMTP_PASSWORD,
    });
    deps = { prisma, sendMail: (m) => transport.sendMail(m), siteUrl: SITE_URL, from: process.env.MAIL_FROM ?? 'Kamito <no-reply@example.vn>', logger };

    const tier = await prisma.tier.create({ data: { code: `pn-t-${run}`, name: 'T', colorHex: '#000000' } });
    const eventType = await prisma.eventType.create({ data: { code: `pn-et-${run}`, name: 'ET', tierId: tier.id } });
    const event = await prisma.event.create({
      data: {
        slug: `pn-ev-${run}`, name: 'Giải Mùa Xuân', nameEn: 'Spring Open', eventTypeId: eventType.id,
        startDate: new Date('2030-01-10'), endDate: new Date('2030-01-12'), timezone: 'Asia/Ho_Chi_Minh',
      },
    });
    const discipline = await prisma.discipline.create({ data: { code: `pn-d-${run}`, name: 'D', competitorKind: 'SINGLES', genderRule: 'OPEN' } });
    const matchFormat = await prisma.matchFormat.create({ data: { name: `pn-mf-${run}`, bestOf: 3, pointsPerGame: 21, winBy: 2, estimatedMinutes: 30 } });
    const subData = { eventId: event.id, disciplineId: discipline.id, format: 'KNOCKOUT' as const, matchFormatId: matchFormat.id };
    const sub = await prisma.subEvent.create({ data: { ...subData, code: 'MS', name: 'Đơn nam', nameEn: 'Men Singles' } });
    const noName = await prisma.subEvent.create({ data: { ...subData, code: 'WS' } });
    catalog = {
      tierId: tier.id, eventTypeId: eventType.id, eventId: event.id, disciplineId: discipline.id,
      matchFormatId: matchFormat.id, subEventId: sub.id, noNameSubEventId: noName.id,
    };
  });

  afterAll(async () => {
    if (userIds.length) await prisma.publicUser.deleteMany({ where: { id: { in: userIds } } });
    if (playerIds.length) await prisma.player.deleteMany({ where: { id: { in: playerIds } } });
    if (catalog) {
      await prisma.event.deleteMany({ where: { id: catalog.eventId } });
      await prisma.eventType.deleteMany({ where: { id: catalog.eventTypeId } });
      await prisma.tier.deleteMany({ where: { id: catalog.tierId } });
      await prisma.discipline.deleteMany({ where: { id: catalog.disciplineId } });
      await prisma.matchFormat.deleteMany({ where: { id: catalog.matchFormatId } });
    }
    await prisma.$disconnect();
  });

  it('sends an approved claim mail in vi, links to /account and sets notifiedAt', async () => {
    const claim = await createClaim('c-ap-vi', { status: 'APPROVED', locale: 'vi' });
    expect(await sendAccountNotice(deps, { kind: 'CLAIM', id: claim.id }, 'job-1')).toBe('sent');
    const mail = await onlyMessage(claim.user.email);
    expect(mail.Subject).toBe('Yêu cầu hồ sơ VĐV của bạn đã được duyệt');
    expect(mail.Text).toContain(`${SITE_URL}/vi/account`);
    expect(mail.HTML).not.toContain('Ghi chú từ BTC');
    expect((await prisma.playerClaim.findUniqueOrThrow({ where: { id: claim.id } })).notifiedAt).not.toBeNull();
  });

  it('sends a rejected claim mail in en with the escaped, labelled BTC note', async () => {
    const note = '<script>alert(1)</script> & more\nsecond line';
    const claim = await createClaim('c-rj-en', { status: 'REJECTED', locale: 'en', note });
    expect(await sendAccountNotice(deps, { kind: 'CLAIM', id: claim.id })).toBe('sent');
    const mail = await onlyMessage(claim.user.email);
    expect(mail.Subject).toBe('Your player profile request was not accepted');
    expect(mail.HTML).not.toContain('<script>');
    expect(mail.HTML).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; more<br>second line');
    expect(mail.HTML).toContain('Note from the organisers');
    expect(mail.Text.replaceAll('\r\n', '\n')).toContain(note);
  });

  for (const status of ['APPROVED', 'REJECTED'] as const) {
    it(`NEW_PROFILE ${status} uses the CLAIM subject and leaks no submitted data`, async () => {
      const claim = await createClaim(`np-${status}`, { status, locale: 'vi', newProfile: true });
      const existing = await createClaim(`ce-${status}`, { status, locale: 'vi' });
      expect(await sendAccountNotice(deps, { kind: 'CLAIM', id: claim.id })).toBe('sent');
      expect(await sendAccountNotice(deps, { kind: 'CLAIM', id: existing.id })).toBe('sent');
      const mail = await onlyMessage(claim.user.email);
      expect(mail.Subject).toBe((await onlyMessage(existing.user.email)).Subject);
      for (const secret of [PROPOSED_NAME, 'Secret', PROPOSED_CLUB, BIRTH, '04/05/2010', '2010', 'Account Name']) {
        expect(mail.HTML).not.toContain(secret);
        expect(mail.Text).not.toContain(secret);
      }
    });
  }

  it('sends registration mails naming event and sub-event in the row locale', async () => {
    const vi = await createRegistration('r-ap-vi', { status: 'APPROVED', locale: 'vi' });
    const en = await createRegistration('r-rj-en', { status: 'REJECTED', locale: 'en' });
    expect(await sendAccountNotice(deps, { kind: 'REGISTRATION', id: vi.id })).toBe('sent');
    expect(await sendAccountNotice(deps, { kind: 'REGISTRATION', id: en.id })).toBe('sent');
    const viMail = await onlyMessage(vi.user.email);
    expect(viMail.Subject).toBe('Đăng ký thi đấu của bạn đã được duyệt');
    expect(viMail.Text).toContain('Giải Mùa Xuân - Đơn nam');
    const enMail = await onlyMessage(en.user.email);
    expect(enMail.Subject).toBe('Your tournament registration was not accepted');
    expect(enMail.Text).toContain('Spring Open - Men Singles');
    expect(enMail.Text).toContain(`${SITE_URL}/en/account`);
    expect((await prisma.registration.findUniqueOrThrow({ where: { id: vi.id } })).notifiedAt).not.toBeNull();
  });

  it('falls back to the sub-event code when it has no name', async () => {
    const reg = await createRegistration('r-code', { locale: 'en', subEventId: catalog.noNameSubEventId });
    expect(await sendAccountNotice(deps, { kind: 'REGISTRATION', id: reg.id })).toBe('sent');
    expect((await onlyMessage(reg.user.email)).Text).toContain('Spring Open - WS');
  });

  it('skips pending and revoked claims and pending registrations as stale', async () => {
    const pending = await createClaim('c-pending', { status: 'PENDING' });
    const revoked = await createClaim('c-revoked', { status: 'REVOKED' });
    const pendingReg = await createRegistration('r-pending', { status: 'PENDING' });
    expect(await sendAccountNotice(deps, { kind: 'CLAIM', id: pending.id })).toBe('skipped-stale');
    expect(await sendAccountNotice(deps, { kind: 'CLAIM', id: revoked.id })).toBe('skipped-stale');
    expect(await sendAccountNotice(deps, { kind: 'REGISTRATION', id: pendingReg.id })).toBe('skipped-stale');
    for (const u of [pending.user, revoked.user, pendingReg.user]) expect(await messagesTo(u.email)).toHaveLength(0);
  });

  it('does not resend once notifiedAt is set', async () => {
    const claim = await createClaim('c-twice');
    expect(await sendAccountNotice(deps, { kind: 'CLAIM', id: claim.id })).toBe('sent');
    expect(await sendAccountNotice(deps, { kind: 'CLAIM', id: claim.id })).toBe('skipped-already-sent');
    expect(await messagesTo(claim.user.email)).toHaveLength(1);
  });

  it('skips an unverified recipient and an unknown id', async () => {
    const claim = await createClaim('c-unverified', { verified: false });
    expect(await sendAccountNotice(deps, { kind: 'CLAIM', id: claim.id })).toBe('skipped-unverified');
    expect(await messagesTo(claim.user.email)).toHaveLength(0);
    expect(await sendAccountNotice(deps, { kind: 'CLAIM', id: randomUUID() })).toBe('skipped-missing');
    expect(await sendAccountNotice(deps, { kind: 'REGISTRATION', id: randomUUID() })).toBe('skipped-missing');
  });

  it('keeps notifiedAt null and rethrows a sanitised error when SMTP fails', async () => {
    const claim = await createClaim('c-smtp');
    const leaky = Object.assign(new Error(`550 <${claim.user.email}> rejected`), { code: 'ECONNRESET', response: claim.user.email });
    const failing: AccountNoticeDeps = { ...deps, sendMail: async () => { throw leaky; } };
    const thrown = (await sendAccountNotice(failing, { kind: 'CLAIM', id: claim.id }).catch((e: Error) => e)) as Error & { code?: string };
    expect(thrown.message).toBe('account notice send failed (ECONNRESET)');
    expect(JSON.stringify({ m: thrown.message, s: thrown.stack })).not.toContain(claim.user.email);
    expect((thrown as { cause?: unknown }).cause).toBeUndefined();
    expect((await prisma.playerClaim.findUniqueOrThrow({ where: { id: claim.id } })).notifiedAt).toBeNull();
  });

  it('logs ids and outcome only: no address, note or event text', async () => {
    const note = 'ZZ-private-note-ZZ';
    const reg = await createRegistration('r-logs', { note, locale: 'en' });
    await sendAccountNotice(deps, { kind: 'REGISTRATION', id: reg.id }, 'job-log');
    const logs = logLines.join('');
    expect(logs).toContain(reg.id);
    expect(logs).toContain('"outcome":"sent"');
    for (const secret of [reg.user.email, note, 'Spring Open', 'Account Name']) expect(logs).not.toContain(secret);
  });
});

describe('handlePublicMailJob dispatch', () => {
  const dispatchDeps = (): PublicMailWorkerDeps => ({ ...deps, prisma } as PublicMailWorkerDeps);

  it('routes send-account-notice to the notice processor', async () => {
    const claim = await createClaim('d-ok');
    const outcome = await handlePublicMailJob(dispatchDeps(), { name: ACCOUNT_NOTICE_JOB, id: 'j', data: { kind: 'CLAIM', id: claim.id } });
    expect(outcome).toBe('sent');
  });

  it('keeps the auth-mail path (unknown mail id is skipped-missing)', async () => {
    expect(await handlePublicMailJob(dispatchDeps(), { name: PUBLIC_MAIL_SEND_JOB, id: 'j', data: { mailId: randomUUID() } })).toBe('skipped-missing');
  });

  it('rejects unknown names and bad payloads as unrecoverable', async () => {
    const d = dispatchDeps();
    const bad = [
      { name: 'other-job', data: {} },
      { name: ACCOUNT_NOTICE_JOB, data: { kind: 'NOPE', id: randomUUID() } },
      { name: ACCOUNT_NOTICE_JOB, data: { kind: 'CLAIM', id: 'not-a-uuid' } },
      { name: ACCOUNT_NOTICE_JOB, data: null },
      { name: PUBLIC_MAIL_SEND_JOB, data: { mailId: 'x' } },
    ];
    for (const job of bad) {
      await expect(handlePublicMailJob(d, { ...job, id: 'j' })).rejects.toBeInstanceOf(UnrecoverableError);
    }
  });
});
