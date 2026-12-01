import { randomInt, randomUUID } from 'node:crypto';
import type { PrismaClient, Registration, SubEvent } from '@kamito/db';
import { PAYMENT_CODE_ALPHABET, PAYMENT_CODE_PREFIX, PAYMENT_CODE_RANDOM_LENGTH, paymentSettings } from '@kamito/shared';
import { receiptKeyFor } from '@kamito/shared/media';
import type { ObjectStorage } from '@kamito/shared/object-storage';

const HOUR_MS = 3_600_000;

type BankOverrides = { bin?: string; accountNumber?: string; accountName?: string };

/**
 * Stores the bank account settings (default: Vietcombank test account) and returns a function that restores the previous rows.
 * Call `restore()` in afterAll so other specs see the default (unset) account again.
 */
export async function configureBankAccount(prisma: PrismaClient, overrides: BankOverrides = {}): Promise<() => Promise<void>> {
  const wanted = [
    [paymentSettings.paymentBankBin.key, overrides.bin ?? '970436'],
    [paymentSettings.paymentBankAccountNumber.key, overrides.accountNumber ?? '0011001234567'],
    [paymentSettings.paymentBankAccountName.key, overrides.accountName ?? 'NGUYEN VAN TEST'],
  ] as const;
  const keys = wanted.map(([key]) => key);
  const previous = await prisma.appSetting.findMany({ where: { key: { in: keys } } });
  for (const [key, value] of wanted) await prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
  return async () => {
    await prisma.appSetting.deleteMany({ where: { key: { in: keys } } });
    for (const row of previous) await prisma.appSetting.create({ data: { key: row.key, value: row.value as never } });
  };
}

export function setSubEventFee(prisma: PrismaClient, subEventId: string, feeVnd: number): Promise<SubEvent> {
  return prisma.subEvent.update({ where: { id: subEventId }, data: { entryFeeVnd: feeVnd } });
}

/** Random code with the production shape: KMT + 6 characters of the unambiguous alphabet. */
export function randomPaymentCode(): string {
  let suffix = '';
  for (let i = 0; i < PAYMENT_CODE_RANDOM_LENGTH; i += 1) suffix += PAYMENT_CODE_ALPHABET[randomInt(PAYMENT_CODE_ALPHABET.length)];
  return `${PAYMENT_CODE_PREFIX}${suffix}`;
}

/** PENDING registration that owes `feeVnd` (snapshot at "submit"); player ids are sorted so the pair-order CHECK holds. */
export function createAwaitingRegistration(
  prisma: PrismaClient,
  input: {
    registrantId: string;
    subEventId: string;
    playerAId: string;
    playerBId?: string;
    feeVnd?: number;
    dueAt?: Date;
    code?: string;
    locale?: string;
  },
): Promise<Registration> {
  const [playerAId, playerBId] = [input.playerAId, ...(input.playerBId ? [input.playerBId] : [])].sort();
  return prisma.registration.create({
    data: {
      registrantId: input.registrantId,
      subEventId: input.subEventId,
      playerAId: playerAId!,
      playerBId: playerBId ?? null,
      status: 'PENDING',
      locale: input.locale ?? 'vi',
      feeVnd: input.feeVnd ?? 150_000,
      paymentCode: input.code ?? randomPaymentCode(),
      paymentDueAt: input.dueAt ?? new Date(Date.now() + 48 * HOUR_MS),
    },
  });
}

/** Mirrors "Đã nhận tiền": paidAt + paidById (an admin User.id). */
export function markPaid(prisma: PrismaClient, registrationId: string, adminId: string): Promise<Registration> {
  return prisma.registration.update({ where: { id: registrationId }, data: { paidAt: new Date(), paidById: adminId } });
}

/** Stores the bytes under the private receipt prefix and records the receipt columns. */
export async function attachReceipt(
  prisma: PrismaClient,
  storage: ObjectStorage,
  registrationId: string,
  { bytes, mime }: { bytes: Buffer; mime: string },
): Promise<Registration> {
  const key = receiptKeyFor(registrationId, randomUUID());
  await storage.put(key, bytes, { contentType: mime });
  return prisma.registration.update({
    where: { id: registrationId },
    data: { receiptKey: key, receiptMime: mime, receiptUploadedAt: new Date() },
  });
}
