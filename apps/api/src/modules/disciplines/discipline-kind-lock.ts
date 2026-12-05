import type { Prisma } from '@kamito/db';

type Tx = Prisma.TransactionClient;

/**
 * Row locks that serialise a discipline kind change against sub-event inserts.
 *
 * Lock order (always discipline first, then sub-event): a kind change takes `FOR UPDATE` on the
 * discipline before counting its sub-events; a sub-event create/bulkCreate takes `FOR KEY SHARE`
 * on its disciplines (ids sorted, so two bulk creates cannot deadlock) before it re-reads the kind
 * and inserts. `FOR UPDATE` conflicts with `FOR KEY SHARE`, so exactly one order wins:
 *   - insert first: the kind change waits, then counts the new sub-event and refuses (409);
 *   - kind change first: the insert waits, then sees the new kind and applies its team rules.
 */
export async function lockDisciplineForKindChange(tx: Tx, disciplineId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "Discipline" WHERE "id" = ${disciplineId} FOR UPDATE`;
}

export async function lockDisciplinesKeyShare(tx: Tx, disciplineIds: string[]): Promise<void> {
  for (const id of [...new Set(disciplineIds)].sort()) {
    await tx.$queryRaw`SELECT "id" FROM "Discipline" WHERE "id" = ${id} FOR KEY SHARE`;
  }
}
