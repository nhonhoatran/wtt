import type { Prisma } from '@kamito/db';
import type { MatchDetailRow } from '../matches/match-result-view.js';
import { toEntryBrief } from '../matches/match-view.js';

type Tx = Prisma.TransactionClient;

export const PLAYER_BUSY = 'PLAYER_BUSY';
export const TABLE_BUSY = 'TABLE_BUSY';

const SIDE_PLAYERS = {
  select: { competitor: { select: { playerId: true, pair: { select: { playerAId: true, playerBId: true } }, team: { select: { members: { select: { playerId: true } } } } } } },
} as const;
type SideRow = Prisma.EntryGetPayload<typeof SIDE_PLAYERS> | null;

/** A team side counts its whole roster: who plays which rubber is not known in advance. */
const playerIds = (sides: SideRow[]): string[] =>
  sides.flatMap((s) => {
    const c = s?.competitor;
    if (!c) return [];
    if (c.team) return c.team.members.map((member) => member.playerId);
    return c.pair ? [c.pair.playerAId, c.pair.playerBId] : c.playerId ? [c.playerId] : [];
  });

/** Non-blocking hints for a match (or a tie's rubber) that is going LIVE: a player already LIVE in the event, or a table that already has a LIVE match. Codes only. */
export async function busyMatchWarnings(tx: Tx, m: Pick<MatchDetailRow, 'id' | 'eventId' | 'tableId' | 'side1Entry' | 'side2Entry'>): Promise<string[]> {
  const live = await tx.match.findMany({
    where: { eventId: m.eventId, status: 'LIVE', id: { not: m.id } },
    select: { tableId: true, side1Entry: SIDE_PLAYERS, side2Entry: SIDE_PLAYERS },
  });
  if (live.length === 0) return [];
  // The locked match already carries its players; no second read while the draw lock is held.
  const own = new Set([m.side1Entry, m.side2Entry].flatMap((entry) => toEntryBrief(entry)?.players.map((p) => p.id) ?? []));
  const warnings: string[] = [];
  if (live.some((o) => playerIds([o.side1Entry, o.side2Entry]).some((id) => own.has(id)))) warnings.push(PLAYER_BUSY);
  if (m.tableId && live.some((o) => o.tableId === m.tableId)) warnings.push(TABLE_BUSY);
  return warnings;
}
