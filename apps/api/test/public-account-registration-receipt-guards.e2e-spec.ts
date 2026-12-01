import { existsSync, readdirSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import sharp from 'sharp';
import { lockRegistrationForUpdate } from '@kamito/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_ACCOUNT_ROUTES, SSR_SECRET_HEADER, VERIFIED_CLIENT_IP_HEADER } from '@kamito/shared';
import { randomIp } from './support/auth-test-kit.js';
import { cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { useTempUploadDir } from './support/media-test-kit.js';
import { cleanupAccountLinks, createClaim, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PUBLIC_ACCOUNT_BASE, PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { configureBankAccount, createAwaitingRegistration } from './support/registration-payment-fixtures.js';

const R = PUBLIC_ACCOUNT_ROUTES;
const CHUNK = 64 * 1024;

describe('receipt upload guards: auth, streamed cap and the due time (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let adminCookie: string;
  let fx: Fixtures;
  let restoreBank: () => Promise<void>;
  let uploads: Awaited<ReturnType<typeof useTempUploadDir>>;
  let png: Buffer;
  const visitors: Visitor[] = [];

  const headers = (cookie?: string) => ({
    [SSR_SECRET_HEADER]: process.env.SSR_INTERNAL_SECRET!,
    [VERIFIED_CLIENT_IP_HEADER]: randomIp(),
    'Content-Type': 'image/png',
    ...(cookie ? { Cookie: cookie } : {}),
  });
  const put = (id: string, body: Buffer, cookie?: string) => {
    const req = kit.admin.http.put(`${PUBLIC_ACCOUNT_BASE}/${R.receipt(id)}`).set(headers(cookie));
    return req.send(body);
  };
  const awaiting = async (label: string, dueAt?: Date) => {
    const visitor = await kit.visitor(label);
    visitors.push(visitor);
    const player = await createPlayer(kit.admin, adminCookie, fx, { fullName: `${label} ${fx.tag}`, gender: 'MALE' });
    await createClaim(kit.prisma, { publicUserId: visitor.id, playerId: player.id, status: 'APPROVED' });
    const row = await createAwaitingRegistration(kit.prisma, { registrantId: visitor.id, subEventId: fx.subEvents.MS!, playerAId: player.id, dueAt });
    return { visitor, row };
  };
  const storedFiles = (id: string) => {
    const dir = path.join(uploads.dir, 'private', 'payment-receipts', id);
    return existsSync(dir) ? readdirSync(dir) : [];
  };

  beforeAll(async () => {
    uploads = await useTempUploadDir();
    kit = await PublicAccountKit.start();
    adminCookie = await kit.adminCookie();
    fx = await createEventFixtures(kit.admin, adminCookie);
    await openEventForRegistration(kit.prisma, fx.eventId);
    restoreBank = await configureBankAccount(kit.prisma);
    png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#336699' } }).png().toBuffer();
  }, 120_000);

  afterAll(async () => {
    try {
      const regs = await kit.prisma.registration.findMany({ where: { registrantId: { in: visitors.map((x) => x.id) } }, select: { id: true } });
      await cleanupAccountLinks(kit.prisma, { publicUserIds: visitors.map((x) => x.id) });
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: regs.map((r) => r.id) } } });
      await cleanupFixtures(kit.admin, fx);
      await restoreBank();
    } finally {
      await kit.close();
      await uploads.cleanup();
    }
  }, 60_000);

  it('answers 401 without a session and 403 with a wrong SSR secret', async () => {
    const { visitor, row } = await awaiting('rg1');
    await put(row.id, png).expect(401);
    await kit.admin.http.put(`${PUBLIC_ACCOUNT_BASE}/${R.receipt(row.id)}`).set({ ...headers(visitor.cookie), [SSR_SECRET_HEADER]: 'wrong-secret' }).send(png).expect(403);
    expect(storedFiles(row.id)).toEqual([]);
  });

  it('answers 404 for another account registration and stores nothing', async () => {
    const { row } = await awaiting('rg2');
    const stranger = await kit.visitor('rg2x');
    visitors.push(stranger);
    expect((await put(row.id, png, stranger.cookie).expect(404)).body.error.code).toBe('REGISTRATION_NOT_FOUND');
    expect(storedFiles(row.id)).toEqual([]);
    expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: row.id } })).receiptKey).toBeNull();
  });

  it('cuts a chunked body without Content-Length at the cap with 413 RECEIPT_TOO_LARGE and keeps nothing', async () => {
    const { visitor, row } = await awaiting('rg3');
    const { port } = (await kit.admin.app.listen(0)).address() as AddressInfo;
    const reply = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = httpRequest({ port, method: 'PUT', path: `${PUBLIC_ACCOUNT_BASE}/${R.receipt(row.id)}`, headers: { ...headers(visitor.cookie), 'Transfer-Encoding': 'chunked' } }, (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode!, body }));
      });
      let answered = false;
      req.on('response', () => (answered = true));
      req.on('error', (error) => (answered ? undefined : reject(error)));
      // 1 MiB + 100 KiB, no declared length: only the streaming cap can stop it.
      for (let sent = 0; sent < 1_153_434; sent += CHUNK) req.write(Buffer.alloc(Math.min(CHUNK, 1_153_434 - sent), 1));
      req.end();
    });
    expect(reply.status).toBe(413);
    expect(JSON.parse(reply.body).error.code).toBe('RECEIPT_TOO_LARGE');
    expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: row.id } })).receiptKey).toBeNull();
    expect(storedFiles(row.id)).toEqual([]);
  });

  it('refuses an upload one minute after the due time with 409 and stores nothing', async () => {
    const { visitor, row } = await awaiting('rg4', new Date(Date.now() - 60_000));
    const res = await put(row.id, png, visitor.cookie).expect(409);
    expect(res.body.error.code).toBe('PAYMENT_NOT_AWAITING');
    expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: row.id } })).receiptKey).toBeNull();
    expect(storedFiles(row.id)).toEqual([]);
  });

  it('re-checks the due time under the row lock and deletes the file it already wrote', async () => {
    const { visitor, row } = await awaiting('rg5', new Date(Date.now() + 3_600_000));
    // A competing transaction holds the row lock, then moves the due time into the past and commits.
    const holder = kit.prisma.$transaction(async (tx) => {
      await lockRegistrationForUpdate(tx, row.id);
      await tx.registration.update({ where: { id: row.id }, data: { paymentDueAt: new Date(Date.now() - 1_000) } });
      await new Promise((resolve) => setTimeout(resolve, 1_500));
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const res = await put(row.id, png, visitor.cookie);
    await holder;
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PAYMENT_NOT_AWAITING');
    expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: row.id } })).receiptKey).toBeNull();
    expect(storedFiles(row.id)).toEqual([]);
  });
});
