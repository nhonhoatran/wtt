import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_ACCOUNT_ROUTES, SSR_SECRET_HEADER, VERIFIED_CLIENT_IP_HEADER } from '@kamito/shared';
import type { ObjectStorage } from '@kamito/shared/object-storage';
import { OBJECT_STORAGE } from '../src/modules/storage/object-storage.provider.js';
import { RECEIPT_STORAGE_BUDGET_MS } from '../src/modules/public-account/registrations/receipt-storage-deadline.js';
import { randomIp } from './support/auth-test-kit.js';
import { cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { useTempUploadDir } from './support/media-test-kit.js';
import { cleanupAccountLinks, createClaim, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PUBLIC_ACCOUNT_BASE, PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { configureBankAccount, createAwaitingRegistration } from './support/registration-payment-fixtures.js';

const CLIENT_BUDGET_MS = 5_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('receipt upload with slow storage stays inside the client timeout (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let adminCookie: string;
  let fx: Fixtures;
  let restoreBank: () => Promise<void>;
  let uploads: Awaited<ReturnType<typeof useTempUploadDir>>;
  let png: Buffer;
  let storage: ObjectStorage;
  const visitors: Visitor[] = [];
  const storedFiles = (id: string) => {
    const dir = path.join(uploads.dir, 'private', 'payment-receipts', id);
    return existsSync(dir) ? readdirSync(dir) : [];
  };

  beforeAll(async () => {
    uploads = await useTempUploadDir();
    kit = await PublicAccountKit.start();
    storage = kit.admin.app.get<ObjectStorage>(OBJECT_STORAGE);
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

  it('answers 503 SERVICE_UNAVAILABLE inside the client budget, records nothing, and removes the object once the slow write lands', async () => {
    expect(RECEIPT_STORAGE_BUDGET_MS).toBeLessThan(CLIENT_BUDGET_MS);
    const visitor = await kit.visitor('slow1');
    visitors.push(visitor);
    const player = await createPlayer(kit.admin, adminCookie, fx, { fullName: `slow ${fx.tag}`, gender: 'MALE' });
    await createClaim(kit.prisma, { publicUserId: visitor.id, playerId: player.id, status: 'APPROVED' });
    const row = await createAwaitingRegistration(kit.prisma, { registrantId: visitor.id, subEventId: fx.subEvents.MS!, playerAId: player.id });

    const realPut = storage.put.bind(storage);
    let landed!: () => void;
    const written = new Promise<void>((resolve) => (landed = resolve));
    storage.put = async (key, body, options) => {
      await sleep(RECEIPT_STORAGE_BUDGET_MS + 1_000);
      await realPut(key, body, options);
      landed();
    };
    try {
      const startedAt = Date.now();
      const res = await kit.admin.http
        .put(`${PUBLIC_ACCOUNT_BASE}/${PUBLIC_ACCOUNT_ROUTES.receipt(row.id)}`)
        .set({ [SSR_SECRET_HEADER]: process.env.SSR_INTERNAL_SECRET!, [VERIFIED_CLIENT_IP_HEADER]: randomIp(), 'Content-Type': 'image/png', Cookie: visitor.cookie })
        .send(png);
      expect(Date.now() - startedAt).toBeLessThan(CLIENT_BUDGET_MS);
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
      const after = await kit.prisma.registration.findUniqueOrThrow({ where: { id: row.id } });
      expect(after).toMatchObject({ receiptKey: null, receiptMime: null, receiptUploadedAt: null });

      await written;
      // The late object is deleted by the service itself; the worker sweep is only the safety net.
      for (let waited = 0; storedFiles(row.id).length > 0 && waited < 5_000; waited += 100) await sleep(100);
      expect(storedFiles(row.id)).toEqual([]);
      expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: row.id } })).receiptKey).toBeNull();
    } finally {
      storage.put = realPut;
    }
  }, 30_000);
});
