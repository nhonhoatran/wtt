import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_ACCOUNT_ROUTES, paymentSettings } from '@kamito/shared';
import { cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { cleanupAccountLinks, createClaim, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { configureBankAccount, createAwaitingRegistration, markPaid, setSubEventFee } from './support/registration-payment-fixtures.js';

const R = PUBLIC_ACCOUNT_ROUTES;
const HOUR_MS = 3_600_000;
const CODE = /^KMT[2-9A-HJKMNP-TV-Z]{6}$/;

describe('visitor registration payments (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let adminCookie: string;
  let fx: Fixtures;
  let restoreBank: () => Promise<void>;
  const visitors: Visitor[] = [];

  const owned = async (label: string) => {
    const visitor = await kit.visitor(label);
    visitors.push(visitor);
    const created = await createPlayer(kit.admin, adminCookie, fx, { fullName: `${label} ${fx.tag}`, gender: 'MALE' });
    await kit.prisma.player.update({ where: { id: created.id }, data: { isPublicProfile: true } });
    await createClaim(kit.prisma, { publicUserId: visitor.id, playerId: created.id, status: 'APPROVED' });
    return { visitor, player: created };
  };
  const register = (visitor: Visitor, code: string, playerId: string) =>
    kit.post(R.registrations, { subEventId: fx.subEvents[code], playerIds: [playerId], locale: 'vi' }, visitor.cookie);

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    adminCookie = await kit.adminCookie();
    fx = await createEventFixtures(kit.admin, adminCookie);
    await openEventForRegistration(kit.prisma, fx.eventId);
    await kit.prisma.event.update({ where: { id: fx.eventId }, data: { paymentDeadlineHours: 24 } });
    restoreBank = await configureBankAccount(kit.prisma);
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
    }
  }, 60_000);

  it('snapshots the fee, code and due time on submit and shows the transfer block', async () => {
    await setSubEventFee(kit.prisma, fx.subEvents.MS!, 150_000);
    const { visitor, player } = await owned('pay1');
    const before = Date.now();
    const res = await register(visitor, 'MS', player.id).expect(201);
    const { payment } = res.body.data;
    expect(payment).toMatchObject({ feeVnd: 150_000, state: 'AWAITING', paidAt: null, receiptUploadedAt: null });
    expect(payment.code).toMatch(CODE);
    expect(payment.transfer).toMatchObject({ bankName: 'Vietcombank', bin: '970436', accountNumber: '0011001234567', accountName: 'NGUYEN VAN TEST' });
    expect(payment.transfer.qrPayload).toMatch(/^000201.*6304[0-9A-F]{4}$/);
    expect(res.body.data.cancelReason).toBeNull();
    expect(JSON.stringify(res.body)).not.toMatch(/receiptKey|receiptMime/);

    const row = await kit.prisma.registration.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(row).toMatchObject({ feeVnd: 150_000, paymentCode: payment.code });
    expect(Math.abs(row.paymentDueAt!.getTime() - row.createdAt.getTime() - 24 * HOUR_MS)).toBeLessThan(5_000);
    expect(Math.abs(row.createdAt.getTime() - before)).toBeLessThan(60_000);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: row.id, action: 'registration.create' } });
    expect(JSON.stringify(audit.after)).toContain('150000');

    // The row keeps its snapshot when BTC edits the fee afterwards.
    await setSubEventFee(kit.prisma, fx.subEvents.MS!, 200_000);
    const listed = await kit.get(R.registrations, visitor.cookie).expect(200);
    expect(listed.body.data[0].payment).toMatchObject({ feeVnd: 150_000, code: payment.code });
    expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: row.id } })).feeVnd).toBe(150_000);
  });

  it('fails closed with PAYMENT_UNAVAILABLE when no bank account is set, and creates no row', async () => {
    await setSubEventFee(kit.prisma, fx.subEvents.MS!, 150_000);
    const { visitor, player } = await owned('pay2');
    const keys = Object.values(paymentSettings).map((def) => def.key);
    await kit.prisma.appSetting.deleteMany({ where: { key: { in: keys } } });
    try {
      const res = await register(visitor, 'MS', player.id).expect(409);
      expect(res.body.error.code).toBe('PAYMENT_UNAVAILABLE');
      expect(await kit.prisma.registration.count({ where: { registrantId: visitor.id } })).toBe(0);
      // A free sub-event does not need the account.
      await register(visitor, 'WS', player.id).expect(201);
    } finally {
      await configureBankAccount(kit.prisma);
    }
  });

  it('keeps free sub-events unchanged (payment null)', async () => {
    const { visitor, player } = await owned('pay3');
    const res = await register(visitor, 'WS', player.id).expect(201);
    expect(res.body.data.payment).toBeNull();
    expect(res.body.data.cancelReason).toBeNull();
    const row = await kit.prisma.registration.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(row).toMatchObject({ feeVnd: 0, paymentCode: null, paymentDueAt: null });
  });

  it('shows PAID without the account, and a visitor cancel then reads REFUND_NEEDED', async () => {
    const { visitor, player } = await owned('pay4');
    const admin = await kit.prisma.user.findFirstOrThrow({ where: { role: 'ADMIN' }, select: { id: true } });
    const row = await createAwaitingRegistration(kit.prisma, { registrantId: visitor.id, subEventId: fx.subEvents.MD!, playerAId: player.id });
    await markPaid(kit.prisma, row.id, admin.id);

    const listed = await kit.get(R.registrations, visitor.cookie).expect(200);
    expect(listed.body.data[0].payment).toMatchObject({ state: 'PAID', transfer: null, canUploadReceipt: false, code: row.paymentCode });
    expect(listed.body.data[0].payment.paidAt).toEqual(expect.any(String));

    const cancelled = await kit.post(R.cancel(row.id), {}, visitor.cookie).expect(200);
    expect(cancelled.body.data).toMatchObject({ status: 'CANCELLED', cancelReason: 'REGISTRANT' });
    expect(cancelled.body.data.payment).toMatchObject({ state: 'REFUND_NEEDED', transfer: null, canUploadReceipt: false });
    expect((await kit.prisma.registration.findUniqueOrThrow({ where: { id: row.id } })).cancelReason).toBe('REGISTRANT');
  });

  it('reports a cancelled unpaid fee row as UNPAID', async () => {
    const { visitor, player } = await owned('pay5');
    const created = await register(visitor, 'MS', player.id).expect(201);
    const cancelled = await kit.post(R.cancel(created.body.data.id), {}, visitor.cookie).expect(200);
    expect(cancelled.body.data.payment).toMatchObject({ state: 'UNPAID', transfer: null });
    expect(cancelled.body.data.cancelReason).toBe('REGISTRANT');
  });

});
