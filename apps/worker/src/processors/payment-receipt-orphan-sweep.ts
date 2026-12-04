import type { PrismaClient } from '@kamito/db';
import { PAYMENT_RECEIPT_PREFIX } from '@kamito/shared/media';
import type { ObjectStorage, StoredObjectInfo } from '@kamito/shared/object-storage';
import type { Logger } from 'pino';
import { failureReason } from './payment-receipt-retention.js';

/** Keys read per run; the caller feeds `next` back so the whole prefix is covered over several runs. */
const DEFAULT_PAGE_SIZE = 500;
/** An object younger than this may belong to an upload that has not committed yet: never touched. */
const DEFAULT_GRACE_MS = 3_600_000;
const REGISTRATION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface OrphanSweepDeps {
  /** Read-only on purpose: the sweep never changes a registration. */
  prisma: { registration: Pick<PrismaClient['registration'], 'findUnique'> };
  storage: Pick<ObjectStorage, 'list' | 'delete'>;
  logger: Pick<Logger, 'warn'>;
  now?: () => Date;
  graceMs?: number;
  pageSize?: number;
  /** Cursor returned by the previous run; unset starts from the beginning. */
  startAfter?: string;
}

export interface OrphanSweepResult {
  deleted: number;
  failed: number;
  /** Keys under the receipt prefix that do not look like `<registration id>/<object>`: left alone. */
  skipped: number;
  /** Pass as `startAfter` next time; undefined once the end of the prefix was reached. */
  next?: string;
}

/** Splits an ascending listing into runs of keys sharing one registration folder (`<prefix><id>/...`). */
function groupByRegistration(items: StoredObjectInfo[]): Map<string, StoredObjectInfo[]> {
  const groups = new Map<string, StoredObjectInfo[]>();
  for (const item of items) {
    const [id, ...rest] = item.key.slice(PAYMENT_RECEIPT_PREFIX.length).split('/');
    const folder = rest.length > 0 && id ? id : '';
    groups.set(folder, [...(groups.get(folder) ?? []), item]);
  }
  return groups;
}

/**
 * Removes receipt objects nothing points at: every object under `private/payment-receipts/<registration id>/` except the one the
 * registration row names, or all of them once the row is gone (cascade delete, crash after upload). Ownership is the registration id
 * folder; the trailing slash makes `abc/` never match `abc1/`. Objects younger than the grace period are skipped (an upload may be
 * about to commit). Deletes are idempotent, a storage or DB error is a counted failure and never changes registration state.
 */
export async function sweepOrphanReceipts(deps: OrphanSweepDeps): Promise<OrphanSweepResult> {
  const cutoff = (deps.now ?? (() => new Date()))().getTime() - (deps.graceMs ?? DEFAULT_GRACE_MS);
  const pageSize = deps.pageSize ?? DEFAULT_PAGE_SIZE;
  const result: OrphanSweepResult = { deleted: 0, failed: 0, skipped: 0 };
  let firstFailure: string | undefined;
  const fail = (error: unknown) => { result.failed += 1; firstFailure ??= failureReason(error); };

  let page: StoredObjectInfo[];
  try {
    page = await deps.storage.list(PAYMENT_RECEIPT_PREFIX, { limit: pageSize, startAfter: deps.startAfter });
  } catch (error) {
    fail(error);
    deps.logger.warn({ failed: result.failed, firstError: firstFailure }, 'payment receipt orphan sweep failed');
    return result;
  }
  const groups = groupByRegistration(page);
  // A full page may cut the last folder in half: leave it for the next run unless it is the only one.
  if (page.length === pageSize && groups.size > 1) groups.delete([...groups.keys()].pop()!);
  const handled = [...groups.values()].flat();
  if (page.length === pageSize) result.next = handled[handled.length - 1]!.key;

  for (const [id, items] of groups) {
    if (!REGISTRATION_ID.test(id)) {
      result.skipped += items.length;
      continue;
    }
    const old = items.filter((item) => item.lastModified.getTime() <= cutoff);
    if (old.length === 0) continue;
    try {
      const row = await deps.prisma.registration.findUnique({ where: { id }, select: { receiptKey: true } });
      for (const { key } of old) {
        if (key === row?.receiptKey || !key.startsWith(`${PAYMENT_RECEIPT_PREFIX}${id}/`)) continue;
        try {
          await deps.storage.delete(key);
          result.deleted += 1;
        } catch (error) {
          fail(error);
        }
      }
    } catch (error) {
      fail(error);
    }
  }
  if (result.failed > 0) deps.logger.warn({ failed: result.failed, firstError: firstFailure }, 'payment receipt orphan sweep failed');
  return result;
}
