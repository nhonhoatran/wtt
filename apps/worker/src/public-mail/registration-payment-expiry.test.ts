import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupExpiredReceipts } from '../processors/payment-receipt-retention.js';
import { createExpiryFixture, hour } from './registration-payment-expiry.fixtures.js';
import { expireUnpaidRegistrations } from './registration-payment-expiry.js';

const { f, logger, setup, teardown, registration, endedSubEvent, waitForRegistrationLockWait, state, noticeJob, expireAudits } = createExpiryFixture();

describe('expireUnpaidRegistrations (real Postgres + real Redis)', () => {
  beforeAll(setup);
  afterAll(teardown);

  it('cancels due unpaid fee rows with a SYSTEM audit and one id-only notice; leaves every other row alone; second run is a no-op', async () => {
    const { prisma, queue } = f;
    const due = await registration('due');
    const paid = await registration('paid', { paid: true });
    const future = await registration('future', { dueMs: hour });
    const free = await registration('free', { feeVnd: 0 });
    const gone = await registration('gone', { status: 'CANCELLED' });
    const receipt = await registration('receipt', { receipt: true });

    const result = await expireUnpaidRegistrations(prisma, queue, logger);
    expect(result.failed).toBe(0);
    expect(result.expired).toBeGreaterThanOrEqual(1);

    expect(await state(due)).toMatchObject({ status: 'CANCELLED', cancelReason: 'PAYMENT_EXPIRED', cancelledAt: expect.any(Date) });
    const audit = await prisma.auditLog.findMany({ where: { entity: 'Registration', entityId: due, action: 'registration.expire' } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actorType: 'SYSTEM', actorId: 'system', before: { status: 'PENDING' }, after: { status: 'CANCELLED', cancelReason: 'PAYMENT_EXPIRED' } });
    expect((await noticeJob(due))?.data).toEqual({ kind: 'REGISTRATION', id: due });

    expect(await state(paid)).toMatchObject({ status: 'PENDING', cancelReason: null });
    expect(await state(future)).toMatchObject({ status: 'PENDING' });
    expect(await state(free)).toMatchObject({ status: 'PENDING' });
    expect(await state(gone)).toMatchObject({ status: 'CANCELLED', cancelReason: 'REGISTRANT' });
    // Q1 = A: a receipt sent before the sweep stops the auto-cancel.
    expect(await state(receipt)).toMatchObject({ status: 'PENDING', cancelReason: null });
    for (const id of [paid, future, free, gone, receipt]) {
      expect(await noticeJob(id), id).toBeUndefined();
      expect(await expireAudits(id)).toBe(0);
    }

    const again = await expireUnpaidRegistrations(prisma, queue, logger);
    expect(again.expired).toBe(0);
    expect(await expireAudits(due)).toBe(1);
  });

  it('skips a row confirmed while the sweep waits on its lock', async () => {
    const { prisma, queue } = f;
    const id = await registration('race');
    let release!: () => void;
    const hold = new Promise<void>((resolve) => { release = resolve; });
    let locked!: () => void;
    const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
    const confirm = prisma.$transaction(async (tx) => {
      await tx.registration.update({ where: { id }, data: { paidAt: new Date(), paidById: 'admin-1' } });
      locked();
      await hold;
    });
    await lockTaken;
    const sweep = expireUnpaidRegistrations(prisma, queue, logger);
    await waitForRegistrationLockWait();
    release();
    await confirm;
    await sweep;
    expect(await state(id)).toMatchObject({ status: 'PENDING', cancelReason: null, paidAt: expect.any(Date) });
    expect(await noticeJob(id)).toBeUndefined();
    expect(await expireAudits(id)).toBe(0);
  });

  it('does not expire a due-passed unpaid row whose event ended yesterday', async () => {
    const id = await registration('endedyesterday', { subEventId: await endedSubEvent('yesterday', 1) });
    await expireUnpaidRegistrations(f.prisma, f.queue, logger);
    expect(await state(id)).toMatchObject({ status: 'PENDING', cancelReason: null });
    expect(await noticeJob(id)).toBeUndefined();
    expect(await expireAudits(id)).toBe(0);
  });

  it('expires a due-passed unpaid row whose event ends today', async () => {
    const id = await registration('endstoday', { subEventId: await endedSubEvent('today', 0) });
    await expireUnpaidRegistrations(f.prisma, f.queue, logger);
    expect(await state(id)).toMatchObject({ status: 'CANCELLED', cancelReason: 'PAYMENT_EXPIRED' });
  });

  it('does not cancel an undecided receipt row after retention cleared its receipt (event ended 40 days ago)', async () => {
    const { prisma, queue, storage } = f;
    const id = await registration('afterretention', { receipt: true, subEventId: await endedSubEvent('retained', 40) });
    const before = await expireUnpaidRegistrations(prisma, queue, logger);
    expect(before.failed).toBe(0);
    expect(await state(id)).toMatchObject({ status: 'PENDING' });

    await cleanupExpiredReceipts({ prisma, storage, logger });
    expect(await prisma.registration.findUniqueOrThrow({ where: { id }, select: { receiptKey: true } })).toEqual({ receiptKey: null });

    const after = await expireUnpaidRegistrations(prisma, queue, logger);
    expect(after.expired).toBe(0);
    expect(await state(id)).toMatchObject({ status: 'PENDING', cancelReason: null });
    expect(await expireAudits(id)).toBe(0);
    expect(await noticeJob(id)).toBeUndefined();
  });

  it('erases the typed partner gender and birth date when a proposal row expires (the name stays as history)', async () => {
    const id = await registration('proposal', { partner: true });
    expect(await state(id)).toMatchObject({ partnerGender: 'FEMALE', partnerBirthDate: expect.any(Date) });
    await expireUnpaidRegistrations(f.prisma, f.queue, logger);
    expect(await state(id)).toMatchObject({ status: 'CANCELLED', cancelReason: 'PAYMENT_EXPIRED', partnerFullName: 'Typed Partner', partnerGender: null, partnerBirthDate: null });
  });

  it('counts a failed notice enqueue but keeps the cancel (the row is the outbox)', async () => {
    const id = await registration('enqfail');
    const broken = { add: async () => { throw new Error('redis down'); } };
    const result = await expireUnpaidRegistrations(f.prisma, broken as never, logger);
    expect(result.failed).toBeGreaterThanOrEqual(1);
    expect(await state(id)).toMatchObject({ status: 'CANCELLED', cancelReason: 'PAYMENT_EXPIRED' });
  });
});
