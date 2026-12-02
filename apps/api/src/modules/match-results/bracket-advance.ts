import { Prisma } from '@kamito/db';
import { conflict } from '../draws/draw-errors.js';
import { markWalkoverForEntry, moveLoserToNext, settleDeferredWalkover } from '../draws/knockout-walkover.js';

type Tx = Prisma.TransactionClient;

export interface AdvanceOutcome {
  /** The next match plus every later match a settled walkover pushed the winner into. */
  matchNos: number[];
  /** Everyone sitting in those matches, including the withdrawn loser of a settled walkover. */
  entryIds: string[];
}

/**
 * Puts the winner of a just-confirmed match into its next match, then settles a pending walkover waiting
 * there (which may cascade further). BYEs never reach this point: they only exist in the first round and
 * are resolved when the draw is derived. Returns what changed, for cache invalidation.
 */
export async function advanceWinner(tx: Tx, match: { nextMatchId: string | null; nextMatchSide: number | null }, winnerEntryId: string): Promise<AdvanceOutcome> {
  if (!match.nextMatchId) return { matchNos: [], entryIds: [] };
  const next = await tx.match.findUniqueOrThrow({ where: { id: match.nextMatchId } });
  const slot = match.nextMatchSide === 1 ? 'side1' : 'side2';
  const occupant = next[`${slot}EntryId`];
  if (occupant && occupant !== winnerEntryId) throw conflict('ADVANCEMENT_CONFLICT', `Trận #${next.matchNo} đã có VĐV khác ở vị trí này`);
  if (!occupant) {
    await tx.match.update({
      where: { id: next.id },
      data: { [`${slot}EntryId`]: winnerEntryId, [`${slot}Source`]: Prisma.DbNull, version: { increment: 1 } },
    });
  }
  // A winner who withdrew earlier (a reopened match re-confirmed) loses its next match by walkover again.
  const winner = await tx.entry.findUniqueOrThrow({ where: { id: winnerEntryId }, select: { status: true } });
  if (winner.status === 'WITHDRAWN') await markWalkoverForEntry(tx, next.drawId, winnerEntryId);
  await settleDeferredWalkover(tx, next.id);
  return collectChain(tx, next.id);
}

/**
 * Puts the loser of a just-confirmed semifinal into the third-place match (see `moveLoserToNext`).
 * A match without a loser slot returns an empty outcome.
 */
export async function advanceLoser(tx: Tx, match: { loserNextMatchId: string | null; loserNextMatchSide: number | null }, loserEntryId: string): Promise<AdvanceOutcome> {
  const nextId = await moveLoserToNext(tx, match, loserEntryId);
  return nextId ? collectChain(tx, nextId) : { matchNos: [], entryIds: [] };
}

/** Follows the winner chain; an official match in it also reports the match its loser moved into (one level). */
async function collectChain(tx: Tx, fromId: string): Promise<AdvanceOutcome> {
  const outcome: AdvanceOutcome = { matchNos: [], entryIds: [] };
  const add = (m: { matchNo: number; side1EntryId: string | null; side2EntryId: string | null }) => {
    outcome.matchNos.push(m.matchNo);
    for (const id of [m.side1EntryId, m.side2EntryId]) if (id) outcome.entryIds.push(id);
  };
  let currentId: string | null = fromId;
  while (currentId) {
    const row: { matchNo: number; status: string; nextMatchId: string | null; loserNextMatchId: string | null; side1EntryId: string | null; side2EntryId: string | null } = await tx.match.findUniqueOrThrow({
      where: { id: currentId },
      select: { matchNo: true, status: true, nextMatchId: true, loserNextMatchId: true, side1EntryId: true, side2EntryId: true },
    });
    add(row);
    if (row.status === 'OFFICIAL' && row.loserNextMatchId) {
      add(await tx.match.findUniqueOrThrow({ where: { id: row.loserNextMatchId }, select: { matchNo: true, side1EntryId: true, side2EntryId: true } }));
    }
    currentId = row.status === 'OFFICIAL' ? row.nextMatchId : null;
  }
  return outcome;
}
