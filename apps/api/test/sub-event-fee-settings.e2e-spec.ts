import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API } from './support/entries-fixtures.js';
import { configureBankAccount } from './support/registration-payment-fixtures.js';
import { AdminRegistrationPaymentKit } from './support/admin-registration-payment-kit.js';

describe('sub-event fee and event deadline settings (real Postgres)', () => {
  let k: AdminRegistrationPaymentKit;

  beforeAll(async () => {
    k = await AdminRegistrationPaymentKit.start();
  }, 120_000);

  afterAll(async () => {
    await k?.close();
  });

  it('sets fee and deadline: bank guard on the fee field, bulk defaults, event deadline', async () => {
    const sub = k.fx.subEvents.WS!;
    const refused = await k.patchSub(sub, { entryFeeVnd: 200_000 }).expect(422);
    expect(refused.body.error).toMatchObject({ code: 'PAYMENT_ACCOUNT_MISSING' });
    expect(refused.body.error.fields.entryFeeVnd).toContain('tài khoản');
    await k.patchSub(sub, { entryFeeVnd: 0 }).expect(200);
    k.restoreBank = await configureBankAccount(k.prisma());
    await k.prisma().draw.create({ data: { subEventId: sub, kind: 'MAIN', status: 'DRAFT', randomSeed: `s-${k.fx.tag}`, size: 4 } });
    const ok = await k.patchSub(sub, { entryFeeVnd: 200_000 }).expect(200);
    expect(ok.body.data.entryFeeVnd).toBe(200_000);
    await k.patchSub(sub, { entryFeeVnd: 60_000_000 }).expect(422);
    const category = await k.prisma().category.create({ data: { kind: 'OPEN', code: `P${randomUUID().slice(0, 6)}`, name: `Fee ${k.fx.tag}` } });
    try {
      const discipline = await k.prisma().discipline.findFirstOrThrow({ where: { code: 'MS' } });
      const bulk = await k.kit.admin.write('post', `${API}/events/${k.fx.eventId}/sub-events/bulk`, k.adminCookie, { items: [{ disciplineId: discipline.id, categoryId: category.id }], defaults: { format: 'KNOCKOUT', entryFeeVnd: 120_000 } }).expect(201);
      expect(bulk.body.data[0].entryFeeVnd).toBe(120_000);
    } finally {
      await k.prisma().subEvent.deleteMany({ where: { eventId: k.fx.eventId, categoryId: category.id } });
      await k.prisma().category.delete({ where: { id: category.id } });
    }
    const event = await k.kit.admin.write('patch', `${API}/events/${k.fx.eventId}`, k.adminCookie, { paymentDeadlineHours: 24 }).expect(200);
    expect(event.body.data.paymentDeadlineHours).toBe(24);
    await k.kit.admin.write('patch', `${API}/events/${k.fx.eventId}`, k.adminCookie, { paymentDeadlineHours: 0 }).expect(422);
    expect(await k.prisma().auditLog.count({ where: { entityId: k.fx.eventId, action: 'event.update' } })).toBeGreaterThan(0);
  });

  it('refuses to delete a sub-event that holds paid registrations', async () => {
    const category = await k.prisma().category.create({ data: { kind: 'OPEN', code: `D${randomUUID().slice(0, 6)}`, name: `Del ${k.fx.tag}` } });
    try {
      const discipline = await k.prisma().discipline.findFirstOrThrow({ where: { code: 'MS' } });
      const created = await k.kit.admin.write('post', `${API}/events/${k.fx.eventId}/sub-events`, k.adminCookie, { disciplineId: discipline.id, categoryId: category.id, format: 'KNOCKOUT' }).expect(201);
      const subId = created.body.data.id as string;
      const row = await k.make({ subEvent: subId });
      await k.pay(row.id, 'confirm').expect(200);
      await k.prisma().event.update({ where: { id: k.fx.eventId }, data: { publishStatus: 'DRAFT' } });
      const url = `${API}/events/${k.fx.eventId}/sub-events/${subId}`;
      expect((await k.kit.admin.write('delete', url, k.adminCookie).expect(409)).body.error.code).toBe('SUB_EVENT_HAS_PAYMENTS');
      expect(await k.prisma().subEvent.count({ where: { id: subId } })).toBe(1);
      await k.pay(row.id, 'unconfirm').expect(200);
      await k.prisma().registration.delete({ where: { id: row.id } });
      await k.kit.admin.write('delete', url, k.adminCookie).expect(200);
    } finally {
      await k.prisma().event.update({ where: { id: k.fx.eventId }, data: { publishStatus: 'PUBLISHED' } });
      await k.prisma().subEvent.deleteMany({ where: { eventId: k.fx.eventId, categoryId: category.id } });
      await k.prisma().category.delete({ where: { id: category.id } });
    }
  });

  it('guards single create and bulk without a bank account, skips an unchanged fee, and audits the old fee', async () => {
    const category = await k.prisma().category.create({ data: { kind: 'OPEN', code: `G${randomUUID().slice(0, 6)}`, name: `Guard ${k.fx.tag}` } });
    try {
      await k.restoreBank?.();
      k.restoreBank = undefined;
      const discipline = await k.prisma().discipline.findFirstOrThrow({ where: { code: 'MS' } });
      const base = { disciplineId: discipline.id, categoryId: category.id };
      const single = await k.kit.admin.write('post', `${API}/events/${k.fx.eventId}/sub-events`, k.adminCookie, { ...base, format: 'KNOCKOUT', entryFeeVnd: 100_000 }).expect(422);
      expect(single.body.error.fields.entryFeeVnd).toBeTruthy();
      const bulk = await k.kit.admin.write('post', `${API}/events/${k.fx.eventId}/sub-events/bulk`, k.adminCookie, { items: [base], defaults: { format: 'KNOCKOUT', entryFeeVnd: 100_000 } }).expect(422);
      expect(bulk.body.error.fields['defaults.entryFeeVnd']).toBeTruthy();
      expect(await k.prisma().subEvent.count({ where: { eventId: k.fx.eventId, categoryId: category.id } })).toBe(0);
      const sub = k.fx.subEvents.WS!;
      await k.prisma().subEvent.update({ where: { id: sub }, data: { entryFeeVnd: 130_000 } });
      await k.patchSub(sub, { entryFeeVnd: 130_000, order: 7 }).expect(200);
      await k.patchSub(sub, { entryFeeVnd: 140_000 }).expect(422);
      k.restoreBank = await configureBankAccount(k.prisma());
      await k.patchSub(sub, { entryFeeVnd: 140_000 }).expect(200);
      const audit = (await k.prisma().auditLog.findMany({ where: { entityId: sub, action: 'subEvent.update' }, orderBy: { createdAt: 'desc' }, take: 1 }))[0]!;
      expect(audit.before).toMatchObject({ entryFeeVnd: 130_000 });
    } finally {
      await k.prisma().category.delete({ where: { id: category.id } });
    }
  });
});
