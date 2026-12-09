import type { Prisma } from '@kamito/db';
import type { PrismaService } from '../prisma/prisma.service.js';

export interface PreviousSnapshot {
  id: string;
  asOfDate: Date;
  publishedAt: Date | null;
}

type Client = PrismaService | Prisma.TransactionClient;

/**
 * Single definition of "previous period": the latest PUBLISHED snapshot of the list other than
 * the given one. Same ordering as the worker's loadPreviousRanks, so summary, rows, publish and
 * the worker's movement all compare against the same snapshot. `sameMethod` (admin summary and rows, 09b) narrows it to
 * periods of the snapshot's own method, like the worker; publish keeps the any-method default because the public pages show the newest period. For an already published snapshot,
 * only snapshots published before it count, so reopening an old period still shows its own predecessor.
 */
export function findPreviousSnapshot(
  client: Client,
  snapshot: { id?: string; rankingListId: string; publishedAt?: Date | null; method?: 'PLACEMENT' | 'ELO' },
  options: { sameMethod?: boolean } = {},
): Promise<PreviousSnapshot | null> {
  return client.rankingSnapshot.findFirst({
    where: {
      rankingListId: snapshot.rankingListId,
      status: 'PUBLISHED',
      ...(options.sameMethod && snapshot.method && { method: snapshot.method }),
      ...(snapshot.id && { id: { not: snapshot.id } }),
      ...(snapshot.publishedAt && { publishedAt: { lt: snapshot.publishedAt } }),
    },
    orderBy: [{ asOfDate: 'desc' }, { publishedAt: 'desc' }],
    select: { id: true, asOfDate: true, publishedAt: true },
  });
}
