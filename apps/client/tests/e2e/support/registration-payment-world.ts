import { randomInt, randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { test as contentTest, expect, type ContentWorld } from './content-fixture';
import { OnlineRegistrationWorld, openAdminSession, signInThroughForm, type PlayerKey } from './online-registration-world';

export const PAID_FEE_VND = 150_000;
export const BANK = { bin: '970436', bankName: 'Vietcombank', accountNumber: '0011001234567', accountName: 'NGUYEN VAN TEST' };
const BANK_KEYS = ['payment.bank.bin', 'payment.bank.accountNumber', 'payment.bank.accountName'] as const;
const HOLDERS_KEY = 'e2e.p24a.bank-holders';
const PREVIOUS_KEY = 'e2e.p24a.bank-previous';
const STALE_HOLDER_MS = 30 * 60_000;
type Holders = Record<string, number>;
type Db = ContentWorld['db'];

/**
 * The bank account is a global setting and both Playwright workers need it, so the first worker in stores the
 * previous rows and the last worker out puts them back (a holder list under an advisory lock; a holder older
 * than 30 minutes is a crashed run and is ignored).
 */
async function withBankLock<T>(db: Db, work: (tx: Parameters<Parameters<Db['$transaction']>[0]>[0]) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(724001)`;
    return work(tx);
  });
}

const readJson = async <T>(tx: { appSetting: Db['appSetting'] }, key: string, fallback: T): Promise<T> =>
  ((await tx.appSetting.findUnique({ where: { key } }))?.value as T | undefined) ?? fallback;

export async function acquireBank(db: Db, holder: string): Promise<void> {
  await withBankLock(db, async (tx) => {
    const now = Date.now();
    const live = Object.fromEntries(Object.entries(await readJson<Holders>(tx, HOLDERS_KEY, {})).filter(([, at]) => now - at < STALE_HOLDER_MS));
    // Snapshot once: a leftover snapshot (a killed run) holds the real original rows and is never overwritten.
    const hasSnapshot = (await tx.appSetting.findUnique({ where: { key: PREVIOUS_KEY } })) !== null;
    if (!hasSnapshot) {
      const previous = await tx.appSetting.findMany({ where: { key: { in: [...BANK_KEYS] } } });
      await tx.appSetting.create({ data: { key: PREVIOUS_KEY, value: previous.map((row) => ({ key: row.key, value: row.value })) as never } });
    }
    const wanted: Array<[string, string]> = [['payment.bank.bin', BANK.bin], ['payment.bank.accountNumber', BANK.accountNumber], ['payment.bank.accountName', BANK.accountName]];
    for (const [key, value] of wanted) await tx.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
    const holders = { ...live, [holder]: now };
    await tx.appSetting.upsert({ where: { key: HOLDERS_KEY }, create: { key: HOLDERS_KEY, value: holders }, update: { value: holders } });
  });
}

export async function releaseBank(db: Db, holder: string): Promise<void> {
  await withBankLock(db, async (tx) => {
    const rest = await readJson<Holders>(tx, HOLDERS_KEY, {});
    delete rest[holder];
    const now = Date.now();
    if (Object.values(rest).some((at) => now - at < STALE_HOLDER_MS)) {
      await tx.appSetting.update({ where: { key: HOLDERS_KEY }, data: { value: rest } });
      return;
    }
    const previous = await readJson<Array<{ key: string; value: never }>>(tx, PREVIOUS_KEY, []);
    await tx.appSetting.deleteMany({ where: { key: { in: [...BANK_KEYS, HOLDERS_KEY, PREVIOUS_KEY] } } });
    for (const row of previous) await tx.appSetting.create({ data: { key: row.key, value: row.value } });
  });
}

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

/** Sets a 4000x3000 random-noise PNG (about 40 MB, far above the 1 MB cap) on the file input with this label, as a phone photo would arrive. */
export async function attachNoisePhoto(page: Page, label: string): Promise<void> {
  await page.evaluate(async (label) => {
    const canvas = document.createElement('canvas');
    canvas.width = 4000;
    canvas.height = 3000;
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(4000, 3000);
    for (let offset = 0; offset < image.data.length; offset += 65_536) crypto.getRandomValues(image.data.subarray(offset, offset + 65_536));
    for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
    context.putImageData(image, 0, 0);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], 'photo.png', { type: 'image/png' }));
    const input = [...document.querySelectorAll('label')].find((l) => l.textContent === label)!.control as HTMLInputElement;
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, label);
}

/** From now on records the size of every file a server action posts; the returned function reads the sizes. */
export async function trackPostedFiles(page: Page): Promise<() => Promise<number[]>> {
  type Sent = { __sent: number[] };
  await page.evaluate(() => {
    const send = window.fetch.bind(window);
    (window as unknown as Sent).__sent = [];
    window.fetch = (input, init) => {
      if (init?.body instanceof FormData) for (const [, value] of init.body) if (value instanceof File) (window as unknown as Sent).__sent.push(value.size);
      return send(input, init);
    };
  });
  return () => page.evaluate(() => (window as unknown as Sent).__sent);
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
