import { PUBLIC_ACCOUNT_ROUTES } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { cleanupAccountLinks, createClaim, createRegistration, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { configureBankAccount, createAwaitingRegistration, markPaid, randomPaymentCode, setSubEventFee } from './support/registration-payment-fixtures.js';

const SETTINGS = '/api/v1/admin/settings';
/** Prisma's message names the violated constraint, so each case pins the exact CHECK. */
const violates = (constraint: string) => new RegExp(`check constraint.*${constraint}|${constraint}.*check constraint`, 'is');

describe('registration payment foundation (real Postgres)', () => {
  let kit: PublicAccountKit;
  let adminCookie: string;
  let fx: Fixtures;
  let slug: string;
  let visitor: Visitor;
  let playerId: string;
  let secondPlayerId: string;
  let subEventId: string;
  const registrationIds: string[] = [];
  const touchedSettings = new Set<string>();
  const prisma = () => kit.prisma;

  const base = () => ({ registrantId: visitor.id, subEventId, playerAId: playerId });
  /** Direct insert for shapes the app never writes; CHECKs run before unique indexes, so the constraint under test always reports first. */
  const raw = (data: object) => prisma().registration.create({ data: { ...base(), locale: 'vi', ...data } });
  const track = async <T extends { id: string }>(row: Promise<T>) => {
    const created = await row;
    registrationIds.push(created.id);
    return created;
  };
  const putSetting = (key: string, value: unknown) => {
    touchedSettings.add(key);
    return kit.admin.write('put', `${SETTINGS}/${key}`, adminCookie, { value });
  };

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    adminCookie = await kit.adminCookie();
    fx = await createEventFixtures(kit.admin, adminCookie);
    await openEventForRegistration(prisma(), fx.eventId);
    slug = (await prisma().event.findUniqueOrThrow({ where: { id: fx.eventId }, select: { slug: true } })).slug;
    subEventId = fx.subEvents.MS!;
    visitor = await kit.visitor('pay');
    const [a, b] = await Promise.all(
      ['A', 'B'].map((label) => createPlayer(kit.admin, adminCookie, fx, { fullName: `Pay ${label} ${fx.tag}`, gender: 'MALE' })),
    );
    playerId = a!.id;
    secondPlayerId = b!.id;
    await createClaim(prisma(), { publicUserId: visitor.id, playerId, status: 'APPROVED' });
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    for (const key of touchedSettings) await kit.admin.write('delete', `${SETTINGS}/${key}`, adminCookie);
    await prisma().registration.deleteMany({ where: { id: { in: registrationIds } } });
    await cleanupAccountLinks(prisma(), { publicUserIds: [visitor.id] });
    await cleanupFixtures(kit.admin, fx);
    await kit.close();
  });

  describe('database CHECKs', () => {
    it('accepts a free registration and an awaiting paid one', async () => {
      const free = await track(createRegistration(prisma(), { registrantId: visitor.id, subEventId: fx.subEvents.WS!, playerIds: [playerId] }));
      expect(free).toMatchObject({ feeVnd: 0, paymentCode: null, paymentDueAt: null, paidAt: null, cancelReason: null });
      const paid = await track(createAwaitingRegistration(prisma(), { ...base(), feeVnd: 150_000 }));
      expect(paid.paymentCode).toMatch(/^KMT[2-9A-HJKMNP-TV-Z]{6}$/);
      expect(paid.paymentDueAt).toBeInstanceOf(Date);
    });

    it('rejects a fee without payment code or due date (shape)', async () => {
      const shape = violates('Registration_payment_shape_check');
      await expect(raw({ feeVnd: 100_000 })).rejects.toThrow(shape);
      await expect(raw({ feeVnd: 100_000, paymentCode: randomPaymentCode() })).rejects.toThrow(shape);
    });

    it('rejects payment columns on a free registration', async () => {
      await expect(raw({ feeVnd: 0, paymentCode: randomPaymentCode(), paymentDueAt: new Date() })).rejects.toThrow(violates('Registration_payment_shape_check'));
    });

    it('rejects a negative fee', async () => {
      await expect(raw({ feeVnd: -1 })).rejects.toThrow(violates('Registration_fee_check'));
    });

    it('rejects refundedAt on a PENDING registration', async () => {
      const now = new Date();
      await expect(
        raw({ feeVnd: 100_000, paymentCode: randomPaymentCode(), paymentDueAt: now, paidAt: now, paidById: 'admin', refundedAt: now, refundedById: 'admin' }),
      ).rejects.toThrow(violates('Registration_refund_check'));
    });

    it('rejects cancelReason on a PENDING registration', async () => {
      await expect(raw({ cancelReason: 'REGISTRANT' })).rejects.toThrow(violates('Registration_cancel_reason_check'));
    });

    it('rejects half-set paid, refund and receipt columns', async () => {
      const now = new Date();
      const owing = () => ({ feeVnd: 100_000, paymentCode: randomPaymentCode(), paymentDueAt: now });
      await expect(raw({ ...owing(), paidAt: now })).rejects.toThrow(violates('Registration_paid_by_check'));
      await expect(raw({ ...owing(), paidById: 'admin' })).rejects.toThrow(violates('Registration_paid_by_check'));
      await expect(raw({ ...owing(), paidAt: now, paidById: 'admin', receiptKey: 'private/payment-receipts/x/y' })).rejects.toThrow(violates('Registration_receipt_check'));
    });

    it('rejects a refund timestamp without its actor (and the reverse) on a paid, cancelled registration', async () => {
      const now = new Date();
      const paid = { feeVnd: 100_000, paymentCode: randomPaymentCode(), paymentDueAt: now, paidAt: now, paidById: 'admin', status: 'CANCELLED' as const };
      await expect(raw({ ...paid, refundedAt: now })).rejects.toThrow(violates('Registration_refund_check'));
      await expect(raw({ ...paid, paymentCode: randomPaymentCode(), refundedById: 'admin' })).rejects.toThrow(violates('Registration_refund_check'));
    });

    it('allows a paid, rejected registration to be refunded and a cancelled one to carry its reason', async () => {
      const row = await track(createAwaitingRegistration(prisma(), { ...base(), playerAId: secondPlayerId, feeVnd: 90_000 }));
      await markPaid(prisma(), row.id, 'admin');
      const refunded = await prisma().registration.update({
        where: { id: row.id },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: 'PAYMENT_EXPIRED', refundedAt: new Date(), refundedById: 'admin' },
      });
      expect(refunded.cancelReason).toBe('PAYMENT_EXPIRED');
    });

    it('rejects a duplicate payment code', async () => {
      const first = await track(createAwaitingRegistration(prisma(), { ...base(), playerAId: secondPlayerId, code: randomPaymentCode() }));
      await prisma().registration.update({ where: { id: first.id }, data: { status: 'REJECTED' } });
      await expect(createAwaitingRegistration(prisma(), { ...base(), subEventId: fx.subEvents.WD!, code: first.paymentCode! })).rejects.toThrow(/paymentCode/);
    });

    it('bounds the sub-event fee and the event deadline', async () => {
      const feeCheck = violates('SubEvent_entry_fee_check');
      const deadlineCheck = violates('Event_payment_deadline_check');
      await expect(setSubEventFee(prisma(), subEventId, -1)).rejects.toThrow(feeCheck);
      await expect(setSubEventFee(prisma(), subEventId, 50_000_001)).rejects.toThrow(feeCheck);
      await expect(prisma().event.update({ where: { id: fx.eventId }, data: { paymentDeadlineHours: 0 } })).rejects.toThrow(deadlineCheck);
      await expect(prisma().event.update({ where: { id: fx.eventId }, data: { paymentDeadlineHours: 337 } })).rejects.toThrow(deadlineCheck);
      const ok = await prisma().event.update({ where: { id: fx.eventId }, data: { paymentDeadlineHours: 72 } });
      expect(ok.paymentDeadlineHours).toBe(72);
      await prisma().event.update({ where: { id: fx.eventId }, data: { paymentDeadlineHours: 48 } });
    });
  });

  describe('settings', () => {
    it('lists the "payments" group with 4 keys (bank x3 and the memo prefix)', async () => {
      const res = await kit.admin.get(SETTINGS, adminCookie).expect(200);
      expect(res.body.groups.at(-1)).toEqual({ key: 'payments', label: 'Thanh toán' });
      const rows = (res.body.data as { key: string; group: string; defaultValue: unknown }[]).filter((row) => row.group === 'payments');
      expect(rows.map((row) => row.key).sort()).toEqual(['payment.bank.accountName', 'payment.bank.accountNumber', 'payment.bank.bin', 'payment.memoPrefix']);
      expect(rows.map((row) => [row.key, row.defaultValue])).toContainEqual(['payment.bank.bin', 'NONE']);
    });

    it('validates the account number on save', async () => {
      await putSetting('payment.bank.accountNumber', '12 34').expect(422);
      const ok = await putSetting('payment.bank.accountNumber', '0011001234567').expect(200);
      expect(ok.body.data.value).toBe('0011001234567');
      await putSetting('payment.bank.bin', '123456').expect(422);
      await putSetting('payment.bank.bin', '970436').expect(200);
    });

    it('rejects control and bidi characters in the holder name with 422, never 500', async () => {
      await putSetting('payment.bank.accountName', 'NGUYEN\u0000 VAN A').expect(422);
      await putSetting('payment.bank.accountName', 'NGUYEN \u202eVAN A').expect(422);
      await putSetting('payment.bank.accountName', 'NGUYỄN VĂN A').expect(200);
    });

    it('configureBankAccount stores and restores the account', async () => {
      const restore = await configureBankAccount(prisma(), { accountName: 'AAA' });
      const stored = await prisma().appSetting.findUniqueOrThrow({ where: { key: 'payment.bank.accountName' } });
      expect(stored.value).toBe('AAA');
      await restore();
    });
  });

  describe('visitor and admin contracts', () => {
    it('registration context carries the per-sub-event fee and the deadline hours', async () => {
      await setSubEventFee(prisma(), subEventId, 120_000);
      const res = await kit.get(PUBLIC_ACCOUNT_ROUTES.registrationContext(slug), visitor.cookie).expect(200);
      expect(res.body.data.event.paymentDeadlineHours).toBe(48);
      const fees = Object.fromEntries((res.body.data.subEvents as { id: string; feeVnd: number }[]).map((item) => [item.id, item.feeVnd]));
      expect(fees[subEventId]).toBe(120_000);
      expect(fees[fx.subEvents.WS!]).toBe(0);
      await setSubEventFee(prisma(), subEventId, 0);
    });

    it('lists a free registration with payment null and cancelReason null (visitor and admin)', async () => {
      const free = await track(createRegistration(prisma(), { registrantId: visitor.id, subEventId: fx.subEvents.WS!, playerIds: [secondPlayerId] }));
      const mine = await kit.get(PUBLIC_ACCOUNT_ROUTES.registrations, visitor.cookie).expect(200);
      const mineRows = (mine.body.data as { id: string; payment: unknown; cancelReason: unknown }[]).filter((row) => row.id === free.id);
      expect(mineRows).toEqual([expect.objectContaining({ id: free.id, payment: null, cancelReason: null })]);
      const admin = await kit.admin.get(`${API}/registrations?filter[subEventId]=${fx.subEvents.WS}`, adminCookie).expect(200);
      const adminRows = (admin.body.data as { id: string; payment: unknown; cancelReason: unknown }[]).filter((row) => row.id === free.id);
      expect(adminRows).toEqual([expect.objectContaining({ id: free.id, payment: null, cancelReason: null })]);
    });
  });
});
