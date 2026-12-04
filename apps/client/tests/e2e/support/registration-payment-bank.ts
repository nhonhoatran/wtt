import type { ContentWorld } from './content-fixture';

export const BANK = { bin: '970436', bankName: 'Vietcombank', accountNumber: '0011001234567', accountName: 'NGUYEN VAN TEST' };
const BANK_KEYS = ['payment.bank.bin', 'payment.bank.accountNumber', 'payment.bank.accountName'] as const;
const HOLDERS_KEY = 'e2e.p24a.bank-holders';
const PREVIOUS_KEY = 'e2e.p24a.bank-previous';
const STALE_HOLDER_MS = 30 * 60_000;
type Holders = Record<string, number>;
export type Db = ContentWorld['db'];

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

