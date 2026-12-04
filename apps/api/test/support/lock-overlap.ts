import type { PrismaClient } from '@kamito/db';

type Run<Tx> = (tx: Tx) => Promise<void>;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface OverlapResult {
  /** `done`, or the database error code of the waiter (55P03 = lock_timeout). */
  outcome: string;
  /** The waiter was seen blocked on a lock whose statement names SubEvent before the holder let go. */
  waitedOnSubEvent: boolean;
  releasedAt: number;
  /** When the waiter finished taking its locks (0 when it timed out). */
  acquiredAt: number;
}

/**
 * Two overlapping real transactions: `holder` takes its locks and keeps them; `waiter` starts afterwards with a bounded
 * lock_timeout. pg_stat_activity proves the waiter is blocked at a SubEvent lock statement. With `releaseAfterWait` the holder then
 * commits and the waiter must finish; otherwise the waiter must hit its lock_timeout while the holder still holds everything.
 */
export async function overlapTransactions<Tx>(
  prisma: PrismaClient,
  input: { holder: Run<Tx>; waiter: Run<Tx>; waitMs: number; releaseAfterWait: boolean },
): Promise<OverlapResult> {
  const transaction = <T>(fn: (tx: Tx) => Promise<T>) => prisma.$transaction(fn as never, { timeout: 30_000, maxWait: 10_000 }) as Promise<T>;
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let acquired!: () => void;
  const holding = new Promise<void>((resolve) => (acquired = resolve));
  const first = transaction(async (tx) => {
    await input.holder(tx);
    acquired();
    await held;
  });
  await holding;
  let acquiredAt = 0;
  const second = transaction(async (tx) => {
    await (tx as { $executeRawUnsafe: (sql: string) => Promise<unknown> }).$executeRawUnsafe(`SET LOCAL lock_timeout = '${input.waitMs}ms'`);
    await input.waiter(tx);
    acquiredAt = Date.now();
  }).then(
    () => 'done',
    (error: unknown) => (/55P03|lock timeout/i.test(`${(error as Error).message} ${JSON.stringify((error as { meta?: unknown }).meta ?? {})}`) ? '55P03' : `other: ${String(error).slice(0, 200)}`),
  );
  let waitedOnSubEvent = false;
  for (let i = 0; i < 200 && !waitedOnSubEvent; i++) {
    const rows = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%FROM "SubEvent"%' AND pid <> pg_backend_pid()`;
    waitedOnSubEvent = (rows[0]?.n ?? 0) > 0;
    if (!waitedOnSubEvent) await sleep(20);
  }
  let releasedAt = 0;
  if (input.releaseAfterWait) {
    releasedAt = Date.now();
    release();
  }
  const outcome = await second;
  if (!input.releaseAfterWait) release();
  await first;
  return { outcome, waitedOnSubEvent, releasedAt, acquiredAt };
}
