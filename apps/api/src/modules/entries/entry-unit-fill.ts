import { lockSubEvent, type Prisma } from '@kamito/db';
import { assertUsableUnit } from '../units/assert-usable-unit.js';
import { defaultEntryUnit } from '../units/entry-unit-default.js';

type Tx = Prisma.TransactionClient;

/** Warning code; the admin app maps it to Vietnamese (write-warnings.ts). */
export const ENTRY_UNIT_AMBIGUOUS_WARNING = 'ENTRY_UNIT_AMBIGUOUS';

/** Current unit id of each player (the open stint); players without a stint map to null. */
export async function loadCurrentUnitIds(tx: Pick<Tx, 'playerUnitHistory'>, playerIds: string[]): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>(playerIds.map((id) => [id, null]));
  const rows = await tx.playerUnitHistory.findMany({ where: { playerId: { in: playerIds }, toDate: null }, select: { playerId: true, unitId: true } });
  for (const row of rows) result.set(row.playerId, row.unitId);
  return result;
}

/**
 * Unit for a new player entry: an explicit `unitId` (null clears) wins and must be active; otherwise the default from the
 * players' current units. An ambiguous pair gets no unit and a warning; an entry is never refused for a missing unit.
 */
export async function resolveCreateUnit(tx: Tx, explicit: string | null | undefined, playerIds: string[]): Promise<{ unitId: string | null; warnings: string[] }> {
  if (explicit !== undefined) {
    if (explicit !== null) await assertUsableUnit(tx, explicit);
    return { unitId: explicit, warnings: [] };
  }
  const current = await loadCurrentUnitIds(tx, playerIds);
  const fallback = defaultEntryUnit({ kind: 'players', playerUnitIds: playerIds.map((id) => current.get(id) ?? null) });
  return { unitId: fallback.unitId, warnings: fallback.ambiguous ? [ENTRY_UNIT_AMBIGUOUS_WARNING] : [] };
}

export interface FillUnitsResult {
  filled: number;
  /** Entries left without a unit because their pair belongs to two units. */
  ambiguous: string[];
  /** Each entry that received a unit, for the audit trail. */
  changes: { entryId: string; unitId: string }[];
}

/** "Điền đơn vị từ hồ sơ VĐV": sets the unit on confirmed entries that have none, where the default is unambiguous. Caller holds no lock yet. */
export async function fillEntryUnits(tx: Tx, subEventId: string): Promise<FillUnitsResult> {
  await lockSubEvent(tx, subEventId);
  const entries = await tx.entry.findMany({
    where: { subEventId, unitId: null, status: 'CONFIRMED' },
    select: {
      id: true,
      competitor: { select: { playerId: true, pair: { select: { playerAId: true, playerBId: true } }, team: { select: { unitId: true } } } },
    },
    orderBy: { id: 'asc' },
  });
  const playerIds = [...new Set(entries.flatMap(({ competitor: c }) => [c.playerId, c.pair?.playerAId, c.pair?.playerBId].filter((id): id is string => !!id)))];
  const current = await loadCurrentUnitIds(tx, playerIds);
  const picks: { entryId: string; unitId: string }[] = [];
  const ambiguous: string[] = [];
  for (const entry of entries) {
    const { competitor: c } = entry;
    const ids = c.team ? [] : [c.playerId, c.pair?.playerAId, c.pair?.playerBId].filter((id): id is string => !!id);
    const pick = c.team ? defaultEntryUnit({ kind: 'team', teamUnitId: c.team.unitId }) : defaultEntryUnit({ kind: 'players', playerUnitIds: ids.map((id) => current.get(id) ?? null) });
    if (pick.ambiguous) ambiguous.push(entry.id);
    else if (pick.unitId) picks.push({ entryId: entry.id, unitId: pick.unitId });
  }
  const changes: FillUnitsResult['changes'] = [];
  for (const pick of picks) {
    // The guard keeps a unit set by someone else in the meantime.
    if ((await tx.entry.updateMany({ where: { id: pick.entryId, unitId: null }, data: { unitId: pick.unitId } })).count === 1) changes.push(pick);
  }
  return { filled: changes.length, ambiguous, changes };
}
