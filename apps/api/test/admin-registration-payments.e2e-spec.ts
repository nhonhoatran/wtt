import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API } from './support/entries-fixtures.js';
import { AdminRegistrationPaymentKit } from './support/admin-registration-payment-kit.js';

describe('admin registration payments (real Postgres)', () => {
  let k: AdminRegistrationPaymentKit;

  beforeAll(async () => {
    k = await AdminRegistrationPaymentKit.start();
  }, 120_000);

  afterAll(async () => {
    await k?.close();
  });

  it('confirms once, audits once, and is idempotent under concurrency', async () => {
    const row = await k.make();
    const first = await k.pay(row.id, 'confirm', k.adminCookie, { note: 'Đã thấy tiền' }).expect(200);
    expect(first.body.data).toMatchObject({ id: row.id, state: 'PAID' });
    expect(first.body.alreadyConfirmed).toBeUndefined();
    const second = await k.pay(row.id, 'confirm').expect(200);
    expect(second.body.alreadyConfirmed).toBe(true);
    expect(await k.audits(row.id, 'registration.payment.confirm')).toBe(1);
    const racing = await k.make();
    const results = await Promise.all([k.pay(racing.id, 'confirm'), k.pay(racing.id, 'confirm'), k.pay(racing.id, 'confirm')]);
    expect(results.map((res) => res.status)).toEqual([200, 200, 200]);
    expect(await k.audits(racing.id, 'registration.payment.confirm')).toBe(1);
  });

  it('refuses confirm on free and non-pending rows, and 404s unknown ids', async () => {
    const free = await k.make({ fee: 0 });
    expect((await k.pay(free.id, 'confirm').expect(409)).body.error.code).toBe('PAYMENT_NOT_REQUIRED');
    const cancelled = await k.make();
    await k.prisma().registration.update({ where: { id: cancelled.id }, data: { status: 'CANCELLED', cancelReason: 'PAYMENT_EXPIRED' } });
    expect((await k.pay(cancelled.id, 'confirm').expect(409)).body.error.code).toBe('REGISTRATION_NOT_PENDING');
    expect((await k.pay(randomUUID(), 'confirm').expect(404)).body.error.code).toBe('REGISTRATION_NOT_FOUND');
    await k.pay('not-a-uuid', 'confirm').expect(400);
  });

  it('approves only paid fee registrations; free ones as before', async () => {
    const row = await k.make();
    const blocked = await k.approve(row.id).expect(409);
    expect(blocked.body.error.code).toBe('PAYMENT_NOT_CONFIRMED');
    await k.pay(row.id, 'confirm').expect(200);
    const ok = await k.approve(row.id).expect(200);
    expect(ok.body.data).toMatchObject({ status: 'APPROVED' });
    expect(ok.body.data.entryId).toBeTruthy();
    const free = await k.make({ fee: 0 });
    await k.approve(free.id).expect(200);
  });

  it('rejects a paid row with refundNeeded, lists it, and tracks the refund idempotently', async () => {
    const awaiting = await k.make();
    expect((await k.pay(awaiting.id, 'refunded').expect(409)).body.error.code).toBe('REFUND_NOT_NEEDED');
    const row = await k.make();
    await k.pay(row.id, 'confirm').expect(200);
    expect((await k.reject(row.id).expect(200)).body.data.refundNeeded).toBe(true);
    const unpaid = await k.make();
    expect((await k.reject(unpaid.id).expect(200)).body.data.refundNeeded).toBe(false);
    const found = await k.list(`filter[payment]=REFUND_NEEDED&filter[eventId]=${k.fx.eventId}`).expect(200);
    expect(found.body.data.map((item: { id: string }) => item.id)).toEqual([row.id]);
    expect(found.body.data[0].payment).toMatchObject({ state: 'REFUND_NEEDED', refundedAt: null });
    const done = await k.pay(row.id, 'refunded').expect(200);
    expect(done.body.data).toMatchObject({ id: row.id, state: 'REFUNDED' });
    await k.pay(row.id, 'refunded').expect(200);
    expect(await k.audits(row.id, 'registration.payment.refund')).toBe(1);
    const after = await k.list(`filter[payment]=REFUND_NEEDED&filter[eventId]=${k.fx.eventId}`).expect(200);
    expect(after.body.data).toEqual([]);
  });

  it('unconfirms a paid pending row, not an approved one', async () => {
    const row = await k.make();
    await k.pay(row.id, 'confirm').expect(200);
    const res = await k.pay(row.id, 'unconfirm').expect(200);
    expect(res.body.data).toMatchObject({ id: row.id, state: 'AWAITING' });
    expect(await k.prisma().registration.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ paidAt: null, paidById: null });
    await k.pay(row.id, 'unconfirm').expect(200);
    expect(await k.audits(row.id, 'registration.payment.unconfirm')).toBe(1);
    await k.pay(row.id, 'confirm').expect(200);
    await k.approve(row.id).expect(200);
    expect((await k.pay(row.id, 'unconfirm').expect(409)).body.error.code).toBe('REGISTRATION_NOT_PENDING');
  });

  it('unconfirms a paid REFUND_NEEDED row without recording a refund, not a refunded one', async () => {
    const row = await k.make();
    await k.pay(row.id, 'confirm').expect(200);
    await k.reject(row.id).expect(200);
    const res = await k.pay(row.id, 'unconfirm', k.adminCookie, { note: 'Bấm nhầm Đã nhận tiền' }).expect(200);
    expect(res.body.data.state).toBe('UNPAID');
    const hit = await k.list(`filter[code]=${row.paymentCode}`).expect(200);
    expect(hit.body.data[0].payment).toMatchObject({ state: 'UNPAID', paidAt: null, refundedAt: null });
    const refundNeeded = await k.list(`filter[payment]=REFUND_NEEDED&filter[code]=${row.paymentCode}`).expect(200);
    expect(refundNeeded.body.data).toEqual([]);
    expect(await k.audits(row.id, 'registration.payment.unconfirm')).toBe(1);
    const refunded = await k.make();
    await k.pay(refunded.id, 'confirm').expect(200);
    await k.reject(refunded.id).expect(200);
    await k.pay(refunded.id, 'refunded').expect(200);
    expect((await k.pay(refunded.id, 'unconfirm').expect(409)).body.error.code).toBe('REGISTRATION_NOT_PENDING');
    const named = await k.list(`filter[code]=${refunded.paymentCode}`).expect(200);
    expect(named.body.data[0].payment.refundedBy).toBeTruthy();
    const audit = await k.prisma().auditLog.findFirstOrThrow({ where: { entityId: refunded.id, action: 'registration.reject' } });
    expect(audit.after).toMatchObject({ refundNeeded: true });
  });

  it('answers 403 to RESULTS_OPERATOR on all four routes', async () => {
    const id = randomUUID();
    for (const action of ['confirm', 'unconfirm', 'refunded']) await k.pay(id, action, k.operatorCookie).expect(403);
    await k.kit.admin.http.get(`${API}/registrations/${id}/receipt`).set('Cookie', k.operatorCookie).expect(403);
  });
});
