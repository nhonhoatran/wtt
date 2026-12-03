import type { Prisma } from '@kamito/db';

type Tx = Prisma.TransactionClient;

const STARTED_RUBBER = { status: { not: 'SCHEDULED' } } satisfies Prisma.TeamRubberWhereInput;

export interface TieRowsCleanup {
  /** Only this member's line-up slots (member removal); default: the entry's whole side. */
  playerId?: string;
  /** Only these ties (replace-entry: the matches it rewrites); default: every tie of the entry. */
  matchIds?: string[];
  /** Error to throw when one of the ties already has a started rubber; default: leave that tie as it is. */
  startedError?: (tie: { matchNo: number }) => Error;
}

/**
 * Locks the entry's ties (Match rows, id order) like every match writer does, so a rubber cannot start and a
 * line-up cannot be saved while a roster or draw change reads them. Lock order: sub-event, entry, then matches.
 */
export async function lockEntryTies(tx: Tx, entryId: string, matchIds?: string[]): Promise<string[]> {
  const rows = await tx.match.findMany({
    where: { OR: [{ side1EntryId: entryId }, { side2EntryId: entryId }], ...(matchIds && { id: { in: matchIds } }) },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  const ids = rows.map((row) => row.id);
  if (ids.length > 0) await tx.$queryRaw`SELECT "id" FROM "Match" WHERE "id" = ANY(${ids}::text[]) ORDER BY "id" FOR UPDATE`;
  return ids;
}

/**
 * Removes line-up rows of unstarted ties (no rubber has left SCHEDULED, checked under the match lock) that still
 * name the team entry or one member. Rubbers exist only while a line-up exists (created at a line-up save), so a
 * tie left without any line-up row loses its blank rubbers. A tie decided as a whole-team walkover has no started
 * rubber either; its line-up was never public, so clearing it is harmless. The version of each touched tie is bumped
 * so an open score drawer reloads.
 */
export async function clearUnstartedTieRows(tx: Tx, entryId: string, options: TieRowsCleanup = {}): Promise<void> {
  // Singles/doubles: nothing to clear and no extra match locks.
  if ((await tx.entry.count({ where: { id: entryId, competitor: { teamId: { not: null } } } })) === 0) return;
  const ids = await lockEntryTies(tx, entryId, options.matchIds);
  if (ids.length === 0) return;
  const ties = await tx.match.findMany({
    where: { id: { in: ids } },
    orderBy: { id: 'asc' },
    select: { id: true, matchNo: true, side1EntryId: true, teamRubbers: { where: STARTED_RUBBER, select: { id: true }, take: 1 } },
  });
  const started = ties.find((tie) => tie.teamRubbers.length > 0);
  if (started && options.startedError) throw options.startedError(started);
  const touched: string[] = [];
  for (const tie of ties.filter((t) => t.teamRubbers.length === 0)) {
    const side = tie.side1EntryId === entryId ? 1 : 2;
    const removed = await tx.teamTieLineup.deleteMany({ where: { matchId: tie.id, side, ...(options.playerId && { playerId: options.playerId }) } });
    let rubbers = 0;
    if ((await tx.teamTieLineup.count({ where: { matchId: tie.id } })) === 0) rubbers = (await tx.teamRubber.deleteMany({ where: { matchId: tie.id } })).count;
    if (removed.count + rubbers > 0) touched.push(tie.id);
  }
  if (touched.length > 0) await tx.match.updateMany({ where: { id: { in: touched } }, data: { version: { increment: 1 } } });
}
