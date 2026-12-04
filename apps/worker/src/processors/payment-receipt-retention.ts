import type { PrismaClient } from '@kamito/db';
import { PAYMENT_RECEIPT_RETENTION_DAYS, safeErrorSummary } from '@kamito/shared';
import { PAYMENT_RECEIPT_PREFIX } from '@kamito/shared/media';
import type { ObjectStorage } from '@kamito/shared/object-storage';
import type { Logger } from 'pino';

/** Bounds one sweep so a backlog cannot hold the worker; the next scheduled run picks up the rest. */
const BATCH_SIZE = 200;
const DAY_MS = 86_400_000;
const MAX_REASON_LENGTH = 200;

export interface ReceiptRetentionDeps {
  prisma: Pick<PrismaClient, 'registration'>;
  storage: Pick<ObjectStorage, 'delete'>;
  logger: Pick<Logger, 'warn'>;
  now?: () => Date;
}

export interface ReceiptRetentionResult {
  cleared: number;
  failed: number;
  /** Rows whose key is outside the receipt prefix: never deleted. */
  skipped: number;
}

/** Error name and message with any receipt key masked: keys name a registration and must not reach the logs. */
export function failureReason(error: unknown): string {
  const { code } = safeErrorSummary(error);
  const name = error instanceof Error ? error.name : 'Error';
  const message = error instanceof Error ? error.message.replace(/private\/payment-receipts\/\S*/g, '<receipt-key>') : '';
  return `${name}${code ? ` (${code})` : ''}: ${message}`.slice(0, MAX_REASON_LENGTH);
}

/**
 * Deletes payment receipts `PAYMENT_RECEIPT_RETENTION_DAYS` after the event's end date: object first, then the columns with a
 * compare-and-set on `receiptKey`. A crash between the two retries on the next run (object delete is idempotent). Only keys under
 * `PAYMENT_RECEIPT_PREFIX` are touched. A storage error (e.g. no private bucket configured) is a counted failure, never a crash;
 * a run with failures logs one summary warning. Logs registration ids and counts only.
 */
export async function cleanupExpiredReceipts(deps: ReceiptRetentionDeps): Promise<ReceiptRetentionResult> {
  const now = (deps.now ?? (() => new Date()))();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const cutoff = new Date(today - PAYMENT_RECEIPT_RETENTION_DAYS * DAY_MS);
  const rows = await deps.prisma.registration.findMany({
    where: { receiptKey: { not: null }, subEvent: { event: { endDate: { lt: cutoff } } } },
    select: { id: true, receiptKey: true },
    take: BATCH_SIZE,
  });
  const result: ReceiptRetentionResult = { cleared: 0, failed: 0, skipped: 0 };
  let firstFailure: string | undefined;
  for (const { id, receiptKey } of rows) {
    if (receiptKey === null) continue;
    if (!receiptKey.startsWith(PAYMENT_RECEIPT_PREFIX)) {
      result.skipped += 1;
      deps.logger.warn({ id }, 'payment receipt key outside the receipt prefix');
      continue;
    }
    try {
      await deps.storage.delete(receiptKey);
      const update = await deps.prisma.registration.updateMany({
        where: { id, receiptKey },
        data: { receiptKey: null, receiptMime: null, receiptUploadedAt: null },
      });
      result.cleared += update.count;
    } catch (error) {
      result.failed += 1;
      firstFailure ??= failureReason(error);
    }
  }
  if (result.failed > 0) deps.logger.warn({ failed: result.failed, firstError: firstFailure }, 'payment receipt cleanup failed');
  return result;
}
