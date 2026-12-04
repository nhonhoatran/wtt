import { randomInt, randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { test as contentTest, expect, type ContentWorld } from './content-fixture';
import { OnlineRegistrationWorld, openAdminSession, signInThroughForm, type PlayerKey } from './online-registration-world';
import { acquireBank, releaseBank } from './registration-payment-bank';
import { assertReceiptStorageConfigured } from './receipt-storage-guard';

export const PAID_FEE_VND = 150_000;
export { BANK } from './registration-payment-bank';
type Db = ContentWorld['db'];

/** An online-registration world whose singles sub-event costs 150 000 đ (doubles stays free), plus DB shortcuts for what BTC and the sweep do. */
export class RegistrationPaymentWorld {
  private readonly holder = randomUUID();

  private constructor(readonly reg: OnlineRegistrationWorld, private readonly db: Db) {}

  static async create(cms: ContentWorld, reg: OnlineRegistrationWorld): Promise<RegistrationPaymentWorld> {
    const world = new RegistrationPaymentWorld(reg, cms.db);
    await cms.db.subEvent.update({ where: { id: reg.subEvents.MS.id }, data: { entryFeeVnd: PAID_FEE_VND } });
    await acquireBank(cms.db, world.holder);
    return world;
  }

  async close(): Promise<void> {
    await releaseBank(this.db, this.holder);
  }

  /** Verified visitor that already owns `key`; its registrations are deleted again by `forget`. */
  async visitor(key: PlayerKey) {
    const visitor = await this.reg.visitor('pay');
    await this.reg.grantPlayer(visitor.id, key);
    return visitor;
  }

  async forget(visitorId: string): Promise<void> {
    await this.db.registration.deleteMany({ where: { registrantId: visitorId } });
    // One approved link per player: the next test grants the same player to its own visitor.
    await this.reg.dropClaims(visitorId);
  }

  setDoublesFee(feeVnd: number) {
    return this.db.subEvent.update({ where: { id: this.reg.subEvents.MD.id }, data: { entryFeeVnd: feeVnd } });
  }

  row(id: string) { return this.db.registration.findUniqueOrThrow({ where: { id } }); }

  /** What "Đã nhận tiền" writes. */
  markPaid(id: string) { return this.db.registration.update({ where: { id }, data: { paidAt: new Date(), paidById: 'e2e-btc' } }); }

  /** What the expiry sweep writes: cancelled, never paid. */
  expire(id: string) {
    return this.db.registration.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: 'PAYMENT_EXPIRED' } });
  }

  /** What BTC does after a paid registration was rejected or cancelled: money back owed, or already returned. */
  refund(id: string, refunded: boolean) {
    return this.db.registration.update({ where: { id }, data: { status: 'REJECTED', reviewedAt: new Date(), paidAt: new Date(), paidById: 'e2e-btc', ...(refunded ? { refundedAt: new Date(), refundedById: 'e2e-btc' } : {}) } });
  }

  /** A receipt on file: the expiry sweep skips the row. */
  sendReceipt(id: string) { return this.db.registration.update({ where: { id }, data: { receiptKey: 'e2e/none', receiptMime: 'image/jpeg', receiptUploadedAt: new Date() } }); }

  /** Deadline in the past while the sweep has not run yet. */
  pastDue(id: string) { return this.db.registration.update({ where: { id }, data: { paymentDueAt: new Date(Date.now() - 60_000) } }); }
}

/** Signs in through the form and waits for the account page, so the next navigation keeps the session. */
export async function signInToAccount(page: Page, email: string): Promise<void> {
  await signInThroughForm(page, email);
  await expect(page).toHaveURL(/\/vi\/account$/);
}

/** Signs in, opens the register page for the singles sub-event and submits; ends on the account page. */
export async function registerSingles(page: Page, pay: RegistrationPaymentWorld, email: string): Promise<string> {
  await signInToAccount(page, email);
  await page.goto(`/vi/account/register/${pay.reg.slug}`);
  await page.getByLabel('Nội dung thi đấu').selectOption(pay.reg.subEvents.MS.id);
  await page.getByRole('button', { name: 'Gửi đăng ký', exact: true }).click();
  await page.waitForURL(/\/vi\/account\?registered=1/);
  return pay.reg.registrationIdFor(email, 'MS');
}

type Visitor = Awaited<ReturnType<RegistrationPaymentWorld['visitor']>>;

export const test = contentTest.extend<{ visitor: Visitor }, { pay: RegistrationPaymentWorld }>({
  pay: [async ({ cms, playwright }, use) => {
    assertReceiptStorageConfigured();
    const request = await playwright.request.newContext();
    const admin = await openAdminSession(cms, request);
    let reg: OnlineRegistrationWorld | undefined;
    let world: RegistrationPaymentWorld | undefined;
    try {
      reg = await OnlineRegistrationWorld.create(cms, admin.cookie);
      world = await RegistrationPaymentWorld.create(cms, reg);
      await use(world);
    } finally {
      try { await world?.close(); } finally {
        try { await reg?.close(); } finally { await admin.release(); await request.dispose(); }
      }
    }
  }, { scope: 'worker', timeout: 120_000 }],
  page: async ({ page }, use) => {
    await page.setExtraHTTPHeaders({ 'x-real-ip': `198.19.${randomInt(1, 255)}.${randomInt(1, 255)}` });
    await use(page);
  },
  visitor: async ({ pay }, use) => {
    const visitor = await pay.visitor('single');
    try { await use(visitor); } finally { await pay.forget(visitor.id); }
  },
});
