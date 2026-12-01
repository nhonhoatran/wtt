import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_ACCOUNT_ROUTES, SSR_SECRET_HEADER, VERIFIED_CLIENT_IP_HEADER } from '@kamito/shared';
import { randomIp } from './support/auth-test-kit.js';
import { cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { cleanupAccountLinks, createClaim, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PUBLIC_ACCOUNT_BASE, PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { configureBankAccount, createAwaitingRegistration } from './support/registration-payment-fixtures.js';

const R = PUBLIC_ACCOUNT_ROUTES;
const S3_ENV = {
  STORAGE_DRIVER: 's3',
  S3_ENDPOINT: 'http://127.0.0.1:1',
  S3_REGION: 'us-east-1',
  S3_ACCESS_KEY_ID: 'test',
  S3_SECRET_ACCESS_KEY: 'test',
  S3_BUCKET: 'kamito-main-test',
  // Same bucket as the public one: no private home for receipts.
  S3_INCOMING_BUCKET: 'kamito-main-test',
} as const;

describe('receipt upload without private storage (real Postgres + Redis, s3 driver with a shared bucket)', () => {
  const saved: Record<string, string | undefined> = {};
  let kit: PublicAccountKit;
  let adminCookie: string;
  let fx: Fixtures;
  let restoreBank: () => Promise<void>;
  let visitor: Visitor;

  beforeAll(async () => {
    for (const [key, value] of Object.entries(S3_ENV)) {
      saved[key] = process.env[key];
      process.env[key] = value;
    }
    kit = await PublicAccountKit.start();
    adminCookie = await kit.adminCookie();
    fx = await createEventFixtures(kit.admin, adminCookie);
    await openEventForRegistration(kit.prisma, fx.eventId);
    restoreBank = await configureBankAccount(kit.prisma);
    visitor = await kit.visitor('ru1');
  }, 120_000);

  afterAll(async () => {
    try {
      await cleanupAccountLinks(kit.prisma, { publicUserIds: [visitor.id] });
      await cleanupFixtures(kit.admin, fx);
      await restoreBank();
    } finally {
      await kit.close();
      for (const key of Object.keys(S3_ENV)) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      }
    }
  }, 60_000);

  it('answers 503 RECEIPT_UPLOAD_UNAVAILABLE and the view offers no upload', async () => {
    const player = await createPlayer(kit.admin, adminCookie, fx, { fullName: `ru1 ${fx.tag}`, gender: 'MALE' });
    await createClaim(kit.prisma, { publicUserId: visitor.id, playerId: player.id, status: 'APPROVED' });
    const row = await createAwaitingRegistration(kit.prisma, { registrantId: visitor.id, subEventId: fx.subEvents.MS!, playerAId: player.id });

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const res = await kit.admin.http
      .put(`${PUBLIC_ACCOUNT_BASE}/${R.receipt(row.id)}`)
      .set({ [SSR_SECRET_HEADER]: process.env.SSR_INTERNAL_SECRET!, [VERIFIED_CLIENT_IP_HEADER]: randomIp(), 'Content-Type': 'image/png', Cookie: visitor.cookie })
      .send(png)
      .expect(503);
    expect(res.body.error.code).toBe('RECEIPT_UPLOAD_UNAVAILABLE');
    expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: row.id } })).receiptKey).toBeNull();

    const listed = await kit.get(R.registrations, visitor.cookie).expect(200);
    expect(listed.body.data[0].payment).toMatchObject({ state: 'AWAITING', canUploadReceipt: false });
    expect(listed.body.data[0].payment.transfer).not.toBeNull();
  });
});
