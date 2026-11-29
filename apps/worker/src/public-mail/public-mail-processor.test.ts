import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { createPrismaClient, type PrismaClient } from '@kamito/db';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sendPublicMail, type PublicMailDeps } from './public-mail-processor.js';
import { createPublicMailTransport } from './public-mail-transport.js';

const SITE_URL = 'https://site.test';

/** Fails (never skips) unless the target is a confirmed local *_test database. */
function assertTestDatabase(env: NodeJS.ProcessEnv): void {
  let url: URL;
  try { url = new URL(env.DATABASE_URL ?? ''); } catch { throw new Error('public-mail tests require a valid DATABASE_URL'); }
  const target = `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || !/^\/[a-z][a-z0-9_]*_test$/.test(url.pathname)
    || env.MIGRATE_CONFIRM_TARGET !== target
    || env.APP_ENV !== 'test') {
    throw new Error('public-mail tests require a confirmed local *_test database (MIGRATE_CONFIRM_TARGET, APP_ENV=test)');
  }
}

const mailpitUrl = process.env.MAILPIT_API_URL ?? '';
const run = Date.now().toString(36) + randomUUID().slice(0, 6);
const userIds: string[] = [];
let prisma: PrismaClient;
const logLines: string[] = [];
const logger = pino({ level: 'info' }, new Writable({ write(chunk, _enc, cb) { logLines.push(String(chunk)); cb(); } }));
let deps: PublicMailDeps;

async function createUser(label: string, emailVerified = false, name = 'Test User') {
  const id = randomUUID();
  const email = `pmail-${run}-${label}@example.test`;
  await prisma.publicUser.create({ data: { id, email, name, emailVerified, privacyAcceptedAt: new Date() } });
  userIds.push(id);
  return { id, email };
}

async function createMail(userId: string, over: Partial<{ kind: 'VERIFY_EMAIL' | 'RESET_PASSWORD'; locale: string; expiresAt: Date }> = {}) {
  const token = `tok-${randomUUID()}`;
  const mail = await prisma.publicAuthMail.create({
    data: { userId, kind: over.kind ?? 'VERIFY_EMAIL', locale: over.locale ?? 'en', token, expiresAt: over.expiresAt ?? new Date(Date.now() + 3_600_000) },
  });
  return { id: mail.id, token };
}

async function messagesTo(email: string): Promise<Array<{ ID: string; Subject: string }>> {
  const res = await fetch(`${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
  expect(res.ok).toBe(true);
  return ((await res.json()) as { messages: Array<{ ID: string; Subject: string }> }).messages;
}

describe('sendPublicMail (real Postgres + real Mailpit)', () => {
  beforeAll(() => {
    assertTestDatabase(process.env);
    if (!mailpitUrl) throw new Error('MAILPIT_API_URL is required for public-mail tests');
    prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL as string });
    const transport = createPublicMailTransport({
      SMTP_HOST: process.env.SMTP_HOST ?? '127.0.0.1',
      SMTP_PORT: Number(process.env.SMTP_PORT ?? 1025),
      SMTP_SECURE: process.env.SMTP_SECURE === 'true',
      SMTP_USER: process.env.SMTP_USER,
      SMTP_PASSWORD: process.env.SMTP_PASSWORD,
    });
    deps = { prisma, sendMail: (m) => transport.sendMail(m), siteUrl: SITE_URL, from: process.env.MAIL_FROM ?? 'Kamito <no-reply@example.vn>', logger };
  });

  afterAll(async () => {
    if (userIds.length) await prisma.publicUser.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it('sends the verification mail, delivers it to Mailpit and deletes the row', async () => {
    const user = await createUser('sent', false, 'Nguyen <b>An</b>');
    const mail = await createMail(user.id, { locale: 'en' });
    expect(await sendPublicMail(deps, mail.id, 'job-1')).toBe('sent');

    const messages = await messagesTo(user.email);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.Subject).toBe('Verify your email address');
    const full = (await (await fetch(`${mailpitUrl}/api/v1/message/${messages[0]?.ID}`)).json()) as { Text: string; HTML: string };
    expect(full.Text).toContain(`${SITE_URL}/en/verify-email#token=${mail.token}`);
    expect(full.HTML).toContain(`#token=${mail.token}`);
    expect(full.HTML).not.toContain('<b>An</b>');
    expect(await prisma.publicAuthMail.findUnique({ where: { id: mail.id } })).toBeNull();
  });

  it('sends the Vietnamese reset mail', async () => {
    const user = await createUser('reset', true);
    const mail = await createMail(user.id, { kind: 'RESET_PASSWORD', locale: 'vi' });
    expect(await sendPublicMail(deps, mail.id)).toBe('sent');
    const messages = await messagesTo(user.email);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.Subject).toBe('Đặt lại mật khẩu của bạn');
  });

  it('skips and deletes an expired row without sending', async () => {
    const user = await createUser('expired');
    const mail = await createMail(user.id, { expiresAt: new Date(Date.now() - 1_000) });
    expect(await sendPublicMail(deps, mail.id)).toBe('skipped-expired');
    expect(await messagesTo(user.email)).toHaveLength(0);
    expect(await prisma.publicAuthMail.findUnique({ where: { id: mail.id } })).toBeNull();
  });

  it('skips a verification mail for an already verified user', async () => {
    const user = await createUser('verified', true);
    const mail = await createMail(user.id);
    expect(await sendPublicMail(deps, mail.id)).toBe('skipped-verified');
    expect(await messagesTo(user.email)).toHaveLength(0);
    expect(await prisma.publicAuthMail.findUnique({ where: { id: mail.id } })).toBeNull();
  });

  it('returns skipped-missing for an unknown id', async () => {
    expect(await sendPublicMail(deps, randomUUID())).toBe('skipped-missing');
  });

  it('keeps the row and rethrows when SMTP fails so BullMQ can retry', async () => {
    const user = await createUser('smtpfail');
    const mail = await createMail(user.id);
    const failing: PublicMailDeps = { ...deps, sendMail: async () => { throw new Error('smtp down'); } };
    await expect(sendPublicMail(failing, mail.id)).rejects.toThrow('public mail send failed');
    expect(await prisma.publicAuthMail.findUnique({ where: { id: mail.id } })).not.toBeNull();
  });

  it('rethrows a sanitised error that never carries the recipient or server text', async () => {
    const user = await createUser('smtpleak');
    const mail = await createMail(user.id);
    const leaky = Object.assign(new Error(`550 5.1.1 <${user.email}>: Recipient address rejected`), { code: 'ECONNRESET', response: user.email });
    const failing: PublicMailDeps = { ...deps, sendMail: async () => { throw leaky; } };
    const thrown = await sendPublicMail(failing, mail.id).catch((error: Error) => error);
    expect(thrown).toBeInstanceOf(Error);
    const error = thrown as Error & { code?: string };
    expect(error.message).toBe('public mail send failed (ECONNRESET)');
    expect(error.code).toBe('ECONNRESET');
    expect(JSON.stringify({ message: error.message, stack: error.stack, own: Object.getOwnPropertyNames(error).map((k) => String((error as never)[k])) })).not.toContain(user.email);
    expect((error as { cause?: unknown }).cause).toBeUndefined();
  });

  it('never logs the token, link, address or name', async () => {
    const user = await createUser('logs', false, 'Secret Name');
    const mail = await createMail(user.id);
    await sendPublicMail(deps, mail.id, 'job-log');
    const logs = logLines.join('');
    expect(logs).toContain(mail.id);
    expect(logs).toContain('"outcome":"sent"');
    for (const secret of [mail.token, user.email, 'Secret Name', 'verify-email', 'token=']) expect(logs).not.toContain(secret);
  });
});
