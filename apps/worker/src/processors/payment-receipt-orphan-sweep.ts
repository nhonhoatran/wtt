import type { PrismaClient } from '@kamito/db';
import { PAYMENT_RECEIPT_PREFIX } from '@kamito/shared/media';
import type { ObjectStorage, StoredObjectInfo } from '@kamito/shared/object-storage';
import type { Logger } from 'pino';
import { failureReason } from './payment-receipt-retention.js';

/** Keys read per run; the caller feeds `next` back so the whole prefix is covered over several runs. */
const DEFAULT_PAGE_SIZE = 500;
/** An object next to a live row's receipt may belong to an upload that has not committed yet: younger than this is never touched. */
const SIBLING_GRACE_MS = 3_600_000;
/** A folder whose row is gone is payment evidence after a restore or a wrong database: it waits this long after its newest object. */
const ROW_GONE_GRACE_MS = 7 * 86_400_000;
/** Circuit breaker: more row-gone folders than this, or more than half of those examined, means "wrong database", not "deleted rows". */
const MAX_ROW_GONE_FOLDERS = 20;
const REGISTRATION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface OrphanSweepDeps {
  /** Read-only on purpose: the sweep never changes a registration. */
  prisma: { registration: Pick<PrismaClient['registration'], 'findMany'> };
  storage: Pick<ObjectStorage, 'list' | 'delete'>;
  logger: Pick<Logger, 'warn' | 'error'>;
  /** Error-tracking hook (the breaker trips are worth a page). */
  report?: (error: Error, tags: Record<string, string>) => void;
  now?: () => Date;
  graceMs?: number;
  rowGoneGraceMs?: number;
  pageSize?: number;
  /** Cursor returned by the previous run; unset starts from the beginning. */
  startAfter?: string;
}

export interface OrphanSweepResult {
  deleted: number;
  failed: number;
  /** Keys under the receipt prefix that do not look like `<registration id>/<object>`: left alone. */
  skipped: number;
  /** Row-gone folders left alone because the circuit breaker tripped. */
  held: number;
  /** Pass as `startAfter` next time; undefined once the end of the prefix was reached. */
  next?: string;
}

interface Run { id: string; items: StoredObjectInfo[] }

/** Contiguous runs of keys sharing one registration folder. A key with no folder is a run of its own (id ''). */
function runsOf(items: StoredObjectInfo[]): Run[] {
  const runs: Run[] = [];
  for (const item of items) {
    const [id, ...rest] = item.key.slice(PAYMENT_RECEIPT_PREFIX.length).split('/');
    const folder = rest.length > 0 && id ? id : '';
    const last = runs[runs.length - 1];
    if (folder !== '' && last?.id === folder) last.items.push(item);
    else runs.push({ id: folder, items: [item] });
  }
  return runs;
}

/**
 * Removes receipt objects nothing points at under `private/payment-receipts/<registration id>/`:
 * - live row: every object except the one the row names, once it is over an hour old;
 * - row gone (cascade delete, crash after upload): the whole folder, but only 7 days after its newest object, and never in a run where
 *   the circuit breaker trips (over 20 such folders, or over half of the folders examined: the database is probably the wrong one).
 * The trailing slash is the ownership boundary (`abc/` never matches `abc1/`). Objects without a modified time are never touched.
 * Deletes are idempotent; storage and DB errors are counted failures and never change a registration.
 */
export async function sweepOrphanReceipts(deps: OrphanSweepDeps): Promise<OrphanSweepResult> {
  const nowMs = (deps.now ?? (() => new Date()))().getTime();
  const siblingCutoff = nowMs - (deps.graceMs ?? SIBLING_GRACE_MS);
  const goneCutoff = nowMs - (deps.rowGoneGraceMs ?? ROW_GONE_GRACE_MS);
  const pageSize = deps.pageSize ?? DEFAULT_PAGE_SIZE;
  const result: OrphanSweepResult = { deleted: 0, failed: 0, skipped: 0, held: 0 };
  let firstFailure: string | undefined;
  const fail = (error: unknown) => { result.failed += 1; firstFailure ??= failureReason(error); };
  const finish = () => {
    if (result.failed > 0) deps.logger.warn({ failed: result.failed, firstError: firstFailure }, 'payment receipt orphan sweep failed');
    return result;
  };

  let page: StoredObjectInfo[];
  try {
    page = await deps.storage.list(PAYMENT_RECEIPT_PREFIX, { limit: pageSize, startAfter: deps.startAfter });
  } catch (error) {
    fail(error);
    return finish();
  }
  const runs = runsOf(page);
  // A full page may cut the last folder in half: leave it for the next run unless it is the only one.
  if (page.length === pageSize && runs.length > 1) runs.pop();
  if (page.length === pageSize) result.next = runs[runs.length - 1]!.items.at(-1)!.key;

  const folders = runs.filter((run) => REGISTRATION_ID.test(run.id));
  result.skipped = runs.filter((run) => !REGISTRATION_ID.test(run.id)).reduce((sum, run) => sum + run.items.length, 0);
  let keep: Map<string, string | null>;
  try {
    const rows = folders.length === 0 ? [] : await deps.prisma.registration.findMany({ where: { id: { in: folders.map((run) => run.id) } }, select: { id: true, receiptKey: true } });
    keep = new Map(rows.map((row) => [row.id, row.receiptKey]));
  } catch (error) {
    fail(error);
    return finish();
  }

  const gone = folders.filter((run) => !keep.has(run.id));
  const tripped = gone.length > MAX_ROW_GONE_FOLDERS || gone.length * 2 > folders.length;
  if (tripped && gone.length > 0) {
    const message = `payment receipt orphan sweep held back ${gone.length} of ${folders.length} folders with no registration row: wrong or restored database?`;
    deps.logger.error({ rowGone: gone.length, examined: folders.length }, message);
    deps.report?.(new Error(message), { job: 'receipt-orphan-sweep' });
  }

  for (const run of folders) {
    const hasRow = keep.has(run.id);
    if (!hasRow && tripped) { result.held += run.items.length; continue; }
    const newest = Math.max(...run.items.map((item) => item.lastModified.getTime()));
    if (!hasRow && newest > goneCutoff) continue;
    for (const { key, lastModified } of run.items) {
      if (key === keep.get(run.id) || !key.startsWith(`${PAYMENT_RECEIPT_PREFIX}${run.id}/`)) continue;
      if (hasRow && lastModified.getTime() > siblingCutoff) continue;
      try {
        await deps.storage.delete(key);
        result.deleted += 1;
      } catch (error) {
        fail(error);
      }
    }
  }
  return finish();
}
