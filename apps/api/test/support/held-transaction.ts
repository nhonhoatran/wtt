import type { PrismaClient } from '@kamito/db';

type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Opens a real transaction (its own pooled connection), runs `work`, and keeps it open while `whileHeld` runs.
 * `whileHeld` gets the holder's backend pid and a `release` that commits it; the transaction is always released
 * and awaited afterwards, so a failing assertion cannot leave locks behind.
 */
export async function withHeldTransaction(
  prisma: PrismaClient,
  work: (tx: Tx) => Promise<void>,
  whileHeld: (holderPid: number, release: () => void) => Promise<void>,
): Promise<void> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let ready!: (pid: number) => void;
  let failed!: (error: unknown) => void;
  const started = new Promise<number>((resolve, reject) => {
    ready = resolve;
    failed = reject;
  });
  const holder = prisma.$transaction(
    async (tx) => {
      try {
        const [row] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid()::int AS pid`;
        await work(tx);
        ready(row!.pid);
      } catch (error) {
        failed(error);
        throw error;
      }
      await gate;
    },
    { timeout: 45_000, maxWait: 10_000 },
  );
  // A transaction that fails to open (pool timeout, connection error) must fail the test now, not hang on `started`.
  holder.catch(failed);
  let pid: number;
  try {
    pid = await started;
  } catch (error) {
    await holder.catch(() => undefined);
    throw error;
  }
  try {
    await whileHeld(pid, release);
  } finally {
    release();
    await holder;
  }
}

/** Waits (bounded) until another backend is blocked behind `holderPid`, as reported by pg_blocking_pids; no fixed sleep proves anything. */
export async function waitUntilBlockedBy(prisma: PrismaClient, holderPid: number, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const rows = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock' AND ${holderPid}::int = ANY(pg_blocking_pids(pid))`;
    if ((rows[0]?.n ?? 0) > 0) return;
    await sleep(25);
  }
  throw new Error(`no backend became blocked behind pid ${holderPid} within ${timeoutMs} ms`);
}
