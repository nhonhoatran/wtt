import { bestPlacedCandidate, rankBestPlaced, type BestPlacedGroupInput, type BestPlacedResult, type StandingLike } from '@kamito/competition-engine';
import type { Prisma } from '@kamito/db';

type Tx = Prisma.TransactionClient;

/** Fresh standings of one group (from `GroupStandingsService.compute`) that replace its stored rows. */
export interface GroupOverride {
  rows: readonly StandingLike[];
  complete: boolean;
}

export interface BestPlacedTable {
  /** The place that competes, advancePerGroup + 1. */
  place: number;
  slots: number;
  result: BestPlacedResult;
  groups: { id: string; code: string }[];
  /** Finished groups whose candidate is still tied (needs a manual tiebreak). */
  undecidedGroups: string[];
}

const STANDING_SELECT = {
  entryId: true,
  played: true,
  won: true,
  lost: true,
  matchPoints: true,
  gamesFor: true,
  gamesAgainst: true,
  pointsFor: true,
  pointsAgainst: true,
  rank: true,
  needsManualTiebreak: true,
} satisfies Prisma.GroupStandingSelect;

const byRank = (a: StandingLike, b: StandingLike) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || (a.entryId < b.entryId ? -1 : 1);

/**
 * Best-placed table of a GROUP draw, from the stored standings (or the fresh `overrides`, keyed by group id).
 * Null when the draw has no best-placed slots (`bestPlacedCount` is NULL, never 0, and lives on the GROUP draw only).
 */
export async function loadBestPlaced(tx: Tx, groupDrawId: string, overrides?: ReadonlyMap<string, GroupOverride>): Promise<BestPlacedTable | null> {
  const draw = await tx.draw.findUnique({
    where: { id: groupDrawId },
    select: { kind: true, advancePerGroup: true, bestPlacedCount: true, randomSeed: true },
  });
  if (!draw || draw.kind !== 'GROUP' || !draw.bestPlacedCount || draw.advancePerGroup === null) return null;

  const [groups, open] = await Promise.all([
    tx.group.findMany({
      where: { drawId: groupDrawId },
      orderBy: [{ order: 'asc' }, { code: 'asc' }],
      select: { id: true, code: true, members: { select: { entryId: true, entry: { select: { status: true } } } }, standings: { select: STANDING_SELECT } },
    }),
    tx.match.groupBy({
      by: ['groupId'],
      where: { drawId: groupDrawId, groupId: { not: null }, isVoided: false, status: { not: 'OFFICIAL' }, OR: [{ resultType: null }, { resultType: { not: 'BYE' } }] },
      _count: { _all: true },
    }),
  ]);
  const openIds = new Set(open.map((o) => o.groupId));

  // An entry that holds a MAIN slot and withdrew later is a knockout withdrawal: it stays eligible here, so a seated table cannot reshape.
  const seatedRows = await tx.bracketPosition.findMany({
    where: { entryId: { not: null }, draw: { kind: 'MAIN', subEvent: { draws: { some: { id: groupDrawId } } } } },
    select: { entryId: true },
  });
  const seated = new Set(seatedRows.map((r) => r.entryId as string));

  const inputs = groups.map((g): BestPlacedGroupInput => {
    const fresh = overrides?.get(g.id);
    const rows = fresh ? [...fresh.rows] : [...g.standings].sort(byRank);
    // Stored ranks are all null until the group was computed once: no candidate yet.
    if (!fresh && rows.length > 0 && rows.every((r) => r.rank === null)) return { group: g.code, complete: false, decided: false, candidate: null };
    const complete = fresh ? fresh.complete : !openIds.has(g.id);
    const withdrawn = new Set(g.members.filter((m) => m.entry.status === 'WITHDRAWN' && !seated.has(m.entryId)).map((m) => m.entryId));
    const { candidate, decided } = bestPlacedCandidate(rows, draw.advancePerGroup as number, withdrawn);
    return { group: g.code, complete, decided, candidate };
  });
  const undecidedGroups = inputs.filter((g) => g.complete && !g.decided).map((g) => g.group);
  const result = rankBestPlaced({ groups: inputs, slots: draw.bestPlacedCount, lotSeed: `${draw.randomSeed}:best-placed` });
  return { place: draw.advancePerGroup + 1, slots: draw.bestPlacedCount, result, groups: groups.map((g) => ({ id: g.id, code: g.code })), undecidedGroups };
}

/** A provisional table is hidden until every group has a candidate row; a final one always shows. */
export function visibleBestPlacedRows(table: BestPlacedTable) {
  return !table.result.final && table.result.rows.length < table.groups.length ? [] : table.result.rows;
}

/** Admin view of the table: rows with entry ids and point totals; `qualified` is what the sync stores. */
export function toAdminBestPlaced(table: BestPlacedTable) {
  const { result } = table;
  return {
    place: table.place,
    slots: table.slots,
    final: result.final,
    rows: visibleBestPlacedRows(table).map((r) => ({
      rank: r.rank,
      group: r.group,
      entryId: r.entryId,
      played: r.played,
      won: r.won,
      lost: r.lost,
      matchPoints: r.matchPoints,
      gamesFor: r.gamesFor,
      gamesAgainst: r.gamesAgainst,
      pointsFor: r.pointsFor,
      pointsAgainst: r.pointsAgainst,
      qualified: r.selected && result.final,
      byLot: r.byLot,
    })),
  };
}
