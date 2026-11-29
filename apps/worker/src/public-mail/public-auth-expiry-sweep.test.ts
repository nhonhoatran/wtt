import { randomUUID } from 'node:crypto';
import { createPrismaClient, type PrismaClient } from '@kamito/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sweepExpiredPublicAuth } from './public-auth-expiry-sweep.js';

/** Fails (never skips) unless the target is a confirmed local *_test database. */
function assertTestDatabase(env: NodeJS.ProcessEnv): void {
  let url: URL;
  try { url = new URL(env.DATABASE_URL ?? ''); } catch { throw new Error('public-auth sweep tests require a valid DATABASE_URL'); }
  const target = `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || !/^\/[a-z][a-z0-9_]*_test$/.test(url.pathname)
    || env.MIGRATE_CONFIRM_TARGET !== target
    || env.APP_ENV !== 'test') {
    throw new Error('public-auth sweep tests require a confirmed local *_test database (MIGRATE_CONFIRM_TARGET, APP_ENV=test)');
  }
}

const run = randomUUID().slice(0, 8);
const hour = 3_600_000;
let prisma: PrismaClient;
let userId: string;
const verificationIds: string[] = [];

describe('sweepExpiredPublicAuth (real Postgres)', () => {
  beforeAll(async () => {
    assertTestDatabase(process.env);
    prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL as string });
    userId = randomUUID();
    await prisma.publicUser.create({ data: { id: userId, email: `sweep-${run}@example.test`, name: 'Sweep', privacyAcceptedAt: new Date() } });
  });

  afterAll(async () => {
    await prisma.publicVerification.deleteMany({ where: { id: { in: verificationIds } } });
    await prisma.publicUser.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it('deletes only expired mail, session and verification rows it created and keeps live ones', async () => {
    const past = new Date(Date.now() - hour);
    const future = new Date(Date.now() + hour);
    const mailData = (expiresAt: Date) => ({ userId, kind: 'RESET_PASSWORD' as const, locale: 'en', token: `tok-${randomUUID()}`, expiresAt });
    const expiredMail = await prisma.publicAuthMail.create({ data: mailData(past) });
    const liveMail = await prisma.publicAuthMail.create({ data: mailData(future) });
    const sessionData = (expiresAt: Date) => ({ id: randomUUID(), token: `st-${randomUUID()}`, userId, expiresAt });
    const expiredSession = await prisma.publicSession.create({ data: sessionData(past) });
    const liveSession = await prisma.publicSession.create({ data: sessionData(future) });
    const verificationData = (expiresAt: Date) => ({ id: randomUUID(), identifier: `sweep-${run}`, value: 'v', expiresAt });
    const expiredVerification = await prisma.publicVerification.create({ data: verificationData(past) });
    const liveVerification = await prisma.publicVerification.create({ data: verificationData(future) });
    verificationIds.push(expiredVerification.id, liveVerification.id);

    const result = await sweepExpiredPublicAuth(prisma);
    // Other suites may leave expired rows behind, so counts are lower bounds; row presence is exact.
    expect(result.mails).toBeGreaterThanOrEqual(1);
    expect(result.sessions).toBeGreaterThanOrEqual(1);
    expect(result.verifications).toBeGreaterThanOrEqual(1);

    expect(await prisma.publicAuthMail.findUnique({ where: { id: expiredMail.id } })).toBeNull();
    expect(await prisma.publicAuthMail.findUnique({ where: { id: liveMail.id } })).not.toBeNull();
    expect(await prisma.publicSession.findUnique({ where: { id: expiredSession.id } })).toBeNull();
    expect(await prisma.publicSession.findUnique({ where: { id: liveSession.id } })).not.toBeNull();
    expect(await prisma.publicVerification.findUnique({ where: { id: expiredVerification.id } })).toBeNull();
    expect(await prisma.publicVerification.findUnique({ where: { id: liveVerification.id } })).not.toBeNull();
  });
});
