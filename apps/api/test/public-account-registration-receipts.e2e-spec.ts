import { existsSync, readdirSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_ACCOUNT_ROUTES, SSR_SECRET_HEADER, VERIFIED_CLIENT_IP_HEADER } from '@kamito/shared';
import { randomIp } from './support/auth-test-kit.js';
import { cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { useTempUploadDir } from './support/media-test-kit.js';
import { cleanupAccountLinks, createClaim, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PUBLIC_ACCOUNT_BASE, PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { configureBankAccount, createAwaitingRegistration, markPaid } from './support/registration-payment-fixtures.js';

const R = PUBLIC_ACCOUNT_ROUTES;

describe('visitor payment receipts (real Postgres + Redis, local private storage)', () => {
  let kit: PublicAccountKit;
  let adminCookie: string;
  let fx: Fixtures;
  let restoreBank: () => Promise<void>;
  let uploads: Awaited<ReturnType<typeof useTempUploadDir>>;
  let png: Buffer;
  const visitors: Visitor[] = [];

  const put = (visitor: Visitor, id: string, body: Buffer, contentType = 'image/png') =>
    kit.admin.http
      .put(`${PUBLIC_ACCOUNT_BASE}/${R.receipt(id)}`)
      .set(SSR_SECRET_HEADER, process.env.SSR_INTERNAL_SECRET!)
      .set(VERIFIED_CLIENT_IP_HEADER, randomIp())
      .set('Cookie', visitor.cookie)
      .set('Content-Type', contentType)
      .send(body);

  const awaiting = async (label: string, subEvent = 'MS') => {
    const visitor = await kit.visitor(label);
    visitors.push(visitor);
    const created = await createPlayer(kit.admin, adminCookie, fx, { fullName: `${label} ${fx.tag}`, gender: 'MALE' });
    await createClaim(kit.prisma, { publicUserId: visitor.id, playerId: created.id, status: 'APPROVED' });
    const row = await createAwaitingRegistration(kit.prisma, { registrantId: visitor.id, subEventId: fx.subEvents[subEvent]!, playerAId: created.id });
    return { visitor, player: created, row };
  };
  const file = (key: string) => path.join(uploads.dir, ...key.split('/'));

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

  it('stores a PNG privately, never echoes the key, and a second upload replaces and deletes the first file', async () => {
    const { visitor, row } = await awaiting('rc1');
    const first = await put(visitor, row.id, png).expect(200);
    expect(first.body.data.payment).toMatchObject({ state: 'AWAITING', receiptUploadedAt: expect.any(String), canUploadReceipt: true });
    expect(JSON.stringify(first.body)).not.toMatch(/receiptKey|private\/|payment-receipts/);

    const saved = await kit.prisma.registration.findUniqueOrThrow({ where: { id: row.id } });
    expect(saved.receiptKey).toMatch(new RegExp(`^private/payment-receipts/${row.id}/[0-9a-f-]{36}$`));
    expect(saved.receiptMime).toBe('image/png');
    expect(existsSync(file(saved.receiptKey!))).toBe(true);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: row.id, action: 'registration.receipt.upload' } });
    expect(audit).toMatchObject({ actorType: 'PUBLIC_USER', actorId: visitor.id, after: { mime: 'image/png', size: png.length } });

    const jpeg = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#aa5500' } }).jpeg().toBuffer();
    await put(visitor, row.id, jpeg, 'image/jpeg').expect(200);
    const replaced = await kit.prisma.registration.findUniqueOrThrow({ where: { id: row.id } });
    expect(replaced.receiptKey).not.toBe(saved.receiptKey);
    expect(replaced.receiptMime).toBe('image/jpeg');
    expect(existsSync(file(replaced.receiptKey!))).toBe(true);
    expect(existsSync(file(saved.receiptKey!))).toBe(false);
  });

  it('refuses HTML and mismatched bodies with 415 and keeps nothing', async () => {
    const { visitor, row } = await awaiting('rc2');
    const html = await put(visitor, row.id, Buffer.from('<html><script>alert(1)</script></html>'), 'text/html').expect(415);
    expect(html.body.error.code).toBe('RECEIPT_INVALID');
    const spoof = await put(visitor, row.id, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/png').expect(415);
    expect(spoof.body.error.code).toBe('RECEIPT_INVALID');
    const wrongType = await put(visitor, row.id, png, 'image/jpeg').expect(415);
    expect(wrongType.body.error.code).toBe('RECEIPT_INVALID');
    const empty = await put(visitor, row.id, Buffer.alloc(0)).expect(415);
    expect(empty.body.error.code).toBe('RECEIPT_INVALID');
    expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: row.id } })).receiptKey).toBeNull();
    const dir = path.join(uploads.dir, 'private', 'payment-receipts', row.id);
    expect(existsSync(dir) ? readdirSync(dir) : []).toEqual([]);
  });

  it('refuses a 1.1 MiB body with 413', async () => {
    const { visitor, row } = await awaiting('rc3');
    // Plain http keeps the 1.1 MiB body and the 413 reply on one socket without a client-side abort.
    const { port } = (await kit.admin.app.listen(0)).address() as AddressInfo;
    const big = Buffer.concat([png, Buffer.alloc(1_153_434 - png.length)]);
    const reply = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = httpRequest(
        {
          port,
          method: 'PUT',
          path: `${PUBLIC_ACCOUNT_BASE}/${R.receipt(row.id)}`,
          headers: {
            [SSR_SECRET_HEADER]: process.env.SSR_INTERNAL_SECRET!,
            [VERIFIED_CLIENT_IP_HEADER]: randomIp(),
            Cookie: visitor.cookie,
            'Content-Type': 'image/png',
            'Content-Length': big.length,
          },
        },
        (res) => {
          let body = '';
          res.on('data', (chunk) => (body += chunk));
          res.on('error', () => undefined);
          res.on('end', () => resolve({ status: res.statusCode!, body }));
        },
      );
      let answered = false;
      req.on('response', () => (answered = true));
      req.on('error', (error) => (answered ? undefined : reject(error)));
      req.end(big);
    });
    expect(reply.status).toBe(413);
    expect(JSON.parse(reply.body).error.code).toBe('RECEIPT_TOO_LARGE');
    expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: row.id } })).receiptKey).toBeNull();
  });

  it('answers 409 for a paid row and 404 for another visitor or an unknown id', async () => {
    const { visitor, row } = await awaiting('rc4');
    const admin = await kit.prisma.user.findFirstOrThrow({ where: { role: 'ADMIN' }, select: { id: true } });
    const stranger = await kit.visitor('rc4x');
    visitors.push(stranger);
    expect((await put(stranger, row.id, png).expect(404)).body.error.code).toBe('REGISTRATION_NOT_FOUND');
    expect((await put(visitor, '00000000-0000-4000-8000-000000000000', png).expect(404)).body.error.code).toBe('REGISTRATION_NOT_FOUND');
    await put(visitor, 'not-a-uuid', png).expect(400);
    await markPaid(kit.prisma, row.id, admin.id);
    expect((await put(visitor, row.id, png).expect(409)).body.error.code).toBe('PAYMENT_NOT_AWAITING');
    expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: row.id } })).receiptKey).toBeNull();
  });

  it('lets the owner of a named partner player upload', async () => {
    const { player, row: single } = await awaiting('rc5', 'MD');
    const partnerOwner = await kit.visitor('rc5p');
    visitors.push(partnerOwner);
    const partner = await createPlayer(kit.admin, adminCookie, fx, { fullName: `rc5p ${fx.tag}`, gender: 'MALE' });
    await createClaim(kit.prisma, { publicUserId: partnerOwner.id, playerId: partner.id, status: 'APPROVED' });
    await kit.prisma.registration.delete({ where: { id: single.id } });
    const row = await createAwaitingRegistration(kit.prisma, { registrantId: single.registrantId, subEventId: fx.subEvents.MD!, playerAId: player.id, playerBId: partner.id });
    const other = await kit.visitor('rc5q');
    visitors.push(other);
    const res = await put(partnerOwner, row.id, png).expect(200);
    expect(res.body.data.byMe).toBe(false);
    expect(res.body.data.payment.canUploadReceipt).toBe(true);
    await put(other, row.id, png).expect(404);
  });

  it('rate limits writes per account with 429', async () => {
    await kit.auth.setSetting('publicAccount.write.userMaxRequests', 5);
    const { visitor, row } = await awaiting('rc6');
    for (let i = 0; i < 5; i += 1) await put(visitor, row.id, png).expect(200);
    const limited = await put(visitor, row.id, png).expect(429);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
  });
});
