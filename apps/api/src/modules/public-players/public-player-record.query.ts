import type { PrismaService } from '../prisma/prisma.service.js';
import { publicPlayerEntryIds, publicPlayerOutcomeByEntriesWhere } from './public-player-results-where.js';

/** Win-loss record: one entry-id query, then both counts in a single transaction. */
export async function publicPlayerRecord(prisma: PrismaService, playerId: string): Promise<{ wins: number; losses: number }> {
  const entryIds = await publicPlayerEntryIds(prisma, playerId);
  if (!entryIds.length) return { wins: 0, losses: 0 };
  const [wins, losses] = await prisma.$transaction([
    prisma.match.count({ where: publicPlayerOutcomeByEntriesWhere(entryIds, 'win') }),
    prisma.match.count({ where: publicPlayerOutcomeByEntriesWhere(entryIds, 'loss') }),
  ]);
  return { wins, losses };
}
