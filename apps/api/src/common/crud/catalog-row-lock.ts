import { Prisma } from '@kamito/db';
import type { Tx } from './catalog-crud-types.js';

const ENTITY = /^[A-Z][A-Za-z]+$/;

/** Closed set of row-lock strengths; it is spliced into SQL, so it must never come from input. */
export type CatalogLockMode = 'NO KEY UPDATE' | 'UPDATE';

/**
 * Locks one catalog row until the transaction ends, so the pre-image read afterwards cannot go stale.
 * 'NO KEY UPDATE' (updates) does not block the KEY SHARE locks that foreign-key checks of child inserts take.
 * 'UPDATE' (deletes) does: a concurrent child insert finishes first, so the in-use check sees it.
 */
export async function lockCatalogRow(tx: Tx, entity: Prisma.ModelName, id: string, mode: CatalogLockMode): Promise<void> {
  if (!ENTITY.test(entity)) throw new Error(`invalid catalog entity name: ${entity}`);
  if (mode !== 'NO KEY UPDATE' && mode !== 'UPDATE') throw new Error(`invalid lock mode: ${String(mode)}`);
  await tx.$queryRaw`SELECT 1 FROM ${Prisma.raw(`"${entity}"`)} WHERE "id" = ${id} FOR ${Prisma.raw(mode)}`;
}
