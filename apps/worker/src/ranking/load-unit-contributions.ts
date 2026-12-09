import type { PrismaClient } from '@kamito/db';
import type { IsoDate, UnitInfo, UnitLedgerRow, UnitStint } from '@kamito/ranking-engine';
import { fromIsoDate, toIsoDate } from './ranking-dates.js';

export interface UnitContributionInput {
  ledger: UnitLedgerRow[];
  stints: Map<string, UnitStint[]>;
  units: Map<string, UnitInfo>;
  /** unitId -> rank in the latest PUBLISHED snapshot that has unit rows. */
  previousRanks: Map<string, number>;
}

/** Ledger rows valid on `asOf` with the unit of their entry, plus stints and unit labels for the unit table. */
export async function loadUnitContributions(
  prisma: PrismaClient,
  listId: string,
  asOf: IsoDate,
  /** kindFallback needs stints of every player, not only those whose points lack an entry unit. */
  options: { allStints?: boolean } = {},
): Promise<UnitContributionInput> {
  const asOfDate = fromIsoDate(asOf);
  // Same `where` as loadSnapshotLedger so both tables read the same ledger rows.
  const ledgerRows = await prisma.rankingPointsEarned.findMany({
    where: { rankingListId: listId, earnedAt: { lte: asOfDate }, expiresAt: { gt: asOfDate } },
    select: { id: true, playerId: true, points: true, earnedAt: true, expiresAt: true, entryId: true, entry: { select: { unitId: true } } },
  });
  const ledger: UnitLedgerRow[] = ledgerRows.map((row) => ({
    id: row.id,
    playerId: row.playerId,
    points: row.points,
    earnedAt: toIsoDate(row.earnedAt),
    expiresAt: toIsoDate(row.expiresAt),
    entryUnitId: row.entry?.unitId ?? null,
    entryId: row.entryId,
  }));

  // Stints only for players whose points lack an entry unit (all players when the kind fallback is on).
  const needStints = [...new Set(ledger.filter((row) => options.allStints || row.entryUnitId === null).map((row) => row.playerId))];
  const history = needStints.length
    ? await prisma.playerUnitHistory.findMany({
        where: { playerId: { in: needStints } },
        select: { playerId: true, unitId: true, fromDate: true, toDate: true },
        orderBy: [{ fromDate: 'asc' }],
      })
    : [];
  const stints = new Map<string, UnitStint[]>();
  for (const h of history) {
    const stint: UnitStint = { unitId: h.unitId, fromDate: toIsoDate(h.fromDate), toDate: h.toDate ? toIsoDate(h.toDate) : null };
    const list = stints.get(h.playerId);
    if (list) list.push(stint);
    else stints.set(h.playerId, [stint]);
  }

  const unitIds = new Set<string>(history.map((h) => h.unitId));
  for (const row of ledger) if (row.entryUnitId) unitIds.add(row.entryUnitId);
  const unitRows = unitIds.size
    ? await prisma.unit.findMany({ where: { id: { in: [...unitIds] } }, select: { id: true, code: true, name: true, nameEn: true, kind: true, isActive: true } })
    : [];
  const units = new Map<string, UnitInfo>(unitRows.map((unit) => [unit.id, unit]));

  return { ledger, stints, units, previousRanks: await loadPreviousUnitRanks(prisma, listId) };
}

/** unitId -> rank in the latest PUBLISHED PLACEMENT snapshot of the list (unit tables exist only there; empty when it has no unit rows). */
export async function loadPreviousUnitRanks(prisma: PrismaClient, listId: string): Promise<Map<string, number>> {
  const latest = await prisma.rankingSnapshot.findFirst({
    where: { rankingListId: listId, status: 'PUBLISHED', method: 'PLACEMENT' },
    orderBy: [{ asOfDate: 'desc' }, { publishedAt: 'desc' }],
    select: { id: true },
  });
  if (!latest) return new Map();
  const rows = await prisma.rankingSnapshotUnitRow.findMany({ where: { snapshotId: latest.id }, select: { unitId: true, rank: true } });
  return new Map(rows.map((row) => [row.unitId, row.rank]));
}
