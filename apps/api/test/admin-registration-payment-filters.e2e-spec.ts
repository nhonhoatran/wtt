import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { PAYMENT_RECEIPT_PREFIX } from '@kamito/shared/media';
import { LocalObjectStorage } from '@kamito/shared/object-storage';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API } from './support/entries-fixtures.js';
import { attachReceipt } from './support/registration-payment-fixtures.js';
import { AdminRegistrationPaymentKit } from './support/admin-registration-payment-kit.js';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

describe('admin registration payment filters and receipts (real Postgres)', () => {
  let k: AdminRegistrationPaymentKit;

  beforeAll(async () => {
    k = await AdminRegistrationPaymentKit.start(true);
  }, 120_000);

  afterAll(async () => {
    await k?.close();
  });

  it('filters AWAITING by due time and finds a code across sub-events', async () => {
    const sub = k.fx.subEvents.XD!;
    const late = await k.make({ subEvent: sub, dueAt: new Date(Date.now() + 40 * 3_600_000) });
    const soon = await k.make({ subEvent: k.fx.subEvents.WD, dueAt: new Date(Date.now() + 2 * 3_600_000) });
    const awaiting = await k.list(`filter[payment]=AWAITING&filter[eventId]=${k.fx.eventId}`).expect(200);
    const ids = awaiting.body.data.map((item: { id: string }) => item.id);
    expect(ids.indexOf(soon.id)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(soon.id)).toBeLessThan(ids.indexOf(late.id));
    expect(awaiting.body.data[0].payment.state).toBe('AWAITING');
    const suffix = late.paymentCode!.slice(3);
    for (const code of [` ${late.paymentCode!.toLowerCase()} `, suffix]) {
      const hit = await k.list(`filter[eventId]=${k.fx.eventId}&filter[code]=${encodeURIComponent(code)}`).expect(200);
      expect(hit.body.data.map((item: { id: string }) => item.id)).toEqual([late.id]);
    }
    const none = await k.list(`filter[eventId]=${k.fx.eventId}&filter[code]=0O1`).expect(200);
    expect(none.body.data).toEqual([]);
    const paid = await k.make();
    await k.pay(paid.id, 'confirm').expect(200);
    const paidList = await k.list(`filter[payment]=PAID&filter[eventId]=${k.fx.eventId}`).expect(200);
    expect(paidList.body.data.map((item: { id: string }) => item.id)).toContain(paid.id);
    expect(paidList.body.data.find((item: { id: string }) => item.id === paid.id).payment.paidBy).toBeTruthy();
  });

  it('streams the receipt to admins only, with hardened headers, never exposing the key', async () => {
    const row = await k.make();
    const none = await k.kit.admin.http.get(`${API}/registrations/${row.id}/receipt`).set('Cookie', k.adminCookie);
    expect(none.status).toBe(404);
    expect(none.body.error.code).toBe('RECEIPT_NOT_FOUND');
    await attachReceipt(k.prisma(), new LocalObjectStorage(k.upload!.dir), row.id, { bytes: PNG, mime: 'image/png' });
    const res = await k.kit.admin.http.get(`${API}/registrations/${row.id}/receipt`).set('Cookie', k.adminCookie).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (chunk: Buffer) => chunks.push(chunk));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect((res.body as Buffer).equals(PNG)).toBe(true);
    expect(res.headers).toMatchObject({
      'content-type': 'image/png',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'cross-origin-resource-policy': 'same-origin',
      'content-security-policy': "default-src 'none'; sandbox",
      'content-disposition': `inline; filename="${row.paymentCode}.png"`,
    });
    const listed = await k.list(`filter[code]=${row.paymentCode}`).expect(200);
    expect(listed.body.data[0].payment.receipt.uploadedAt).toBeTruthy();
    expect(JSON.stringify(listed.body)).not.toContain('receiptKey');
    expect(JSON.stringify(listed.body)).not.toContain('private/payment-receipts');
  });

  it('ANDs the payment filter with status and mirrors the derived states', async () => {
    const pendingPaid = await k.make();
    const approvedPaid = await k.make();
    const cancelledPaid = await k.make();
    const rejectedPaid = await k.make();
    for (const row of [pendingPaid, approvedPaid, cancelledPaid, rejectedPaid]) await k.pay(row.id, 'confirm').expect(200);
    await k.approve(approvedPaid.id).expect(200);
    await k.reject(rejectedPaid.id).expect(200);
    await k.prisma().registration.update({ where: { id: cancelledPaid.id }, data: { status: 'CANCELLED', cancelReason: 'REGISTRANT' } });
    const mine = new Set([pendingPaid.id, approvedPaid.id, cancelledPaid.id, rejectedPaid.id]);
    const ids = async (query: string) =>
      ((await k.list(`filter[eventId]=${k.fx.eventId}&${query}`).expect(200)).body.data as { id: string }[]).map((item) => item.id).filter((id) => mine.has(id));
    expect(await ids('filter[status]=CANCELLED&filter[payment]=REFUND_NEEDED')).toEqual([cancelledPaid.id]);
    expect(await ids('filter[payment]=REFUND_NEEDED')).toHaveLength(2);
    expect(await ids('filter[status]=PENDING&filter[payment]=REFUND_NEEDED')).toEqual([]);
    expect(await ids('filter[status]=APPROVED&filter[payment]=AWAITING')).toEqual([]);
    expect(await ids('filter[status]=APPROVED&filter[payment]=PAID')).toEqual([approvedPaid.id]);
    expect(await ids('filter[status]=PENDING&filter[payment]=PAID')).toEqual([pendingPaid.id]);
    expect(await ids('filter[payment]=PAID')).toHaveLength(2);
  });

  it('answers an empty page to a long pasted statement line', async () => {
    const line = 'KMT7F3K9Q NGUYEN VAN A CHUYEN KHOAN LE PHI';
    expect(line.length).toBeGreaterThan(40);
    const res = await k.list(`filter[code]=${encodeURIComponent(line)}`).expect(200);
    expect(res.body.data).toEqual([]);
  });

  it('binds the receipt to its registration and lets real storage failures surface', async () => {
    const storage = new LocalObjectStorage(k.upload!.dir);
    const owner = await k.make();
    const stored = await attachReceipt(k.prisma(), storage, owner.id, { bytes: PNG, mime: 'image/png' });
    const receipt = (id: string) => k.kit.admin.http.get(`${API}/registrations/${id}/receipt`).set('Cookie', k.adminCookie);
    const other = await k.make();
    await k.prisma().registration.update({ where: { id: other.id }, data: { receiptKey: stored.receiptKey, receiptMime: 'image/png', receiptUploadedAt: new Date() } });
    expect((await receipt(other.id)).status).toBe(404);
    await k.prisma().registration.update({ where: { id: owner.id }, data: { receiptMime: 'text/html' } });
    expect((await receipt(owner.id)).status).toBe(404);
    // A directory where the file should be: the real local driver fails with EISDIR, which is not "not found".
    const broken = await k.make();
    const key = `${PAYMENT_RECEIPT_PREFIX}${broken.id}/dir`;
    await mkdir(path.join(k.upload!.dir, ...key.split('/')), { recursive: true });
    await k.prisma().registration.update({ where: { id: broken.id }, data: { receiptKey: key, receiptMime: 'image/png', receiptUploadedAt: new Date() } });
    expect((await receipt(broken.id)).status).toBe(500);
  });
});
