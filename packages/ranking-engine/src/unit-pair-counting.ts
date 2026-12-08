import type { UnitLedgerRow } from './unit-table.js';

const nameCollator = new Intl.Collator('vi');

export interface AttributedRow {
  row: UnitLedgerRow;
  unitId: string;
}

/**
 * ONCE_PER_UNIT: ids of ledger rows that must not add to the unit total because the player is the weaker half of a
 * same-unit doubles pair (same entry, same unit, two or more players). The player with the higher points of that entry
 * counts; equal points -> first by Vietnamese alphabetical order of the full name (then by id). Rows without an entry are never skipped.
 */
export function pairPartnerRowIds(rows: readonly AttributedRow[], playerNames: ReadonlyMap<string, string> | undefined): Set<string> {
  // `entryId|unitId` -> playerId -> points of that entry
  const groups = new Map<string, Map<string, number>>();
  for (const { row, unitId } of rows) {
    if (!row.entryId) continue;
    const key = `${row.entryId}|${unitId}`;
    let players = groups.get(key);
    if (!players) groups.set(key, (players = new Map()));
    players.set(row.playerId, (players.get(row.playerId) ?? 0) + row.points);
  }
  const nameOf = (playerId: string) => playerNames?.get(playerId) ?? playerId;
  const losers = new Map<string, Set<string>>();
  for (const [key, players] of groups) {
    if (players.size < 2) continue;
    const ordered = [...players].sort(([aId, a], [bId, b]) => b - a || nameCollator.compare(nameOf(aId), nameOf(bId)) || (aId < bId ? -1 : 1));
    losers.set(key, new Set(ordered.slice(1).map(([playerId]) => playerId)));
  }
  const skipped = new Set<string>();
  for (const { row, unitId } of rows) {
    if (row.entryId && losers.get(`${row.entryId}|${unitId}`)?.has(row.playerId)) skipped.add(row.id);
  }
  return skipped;
}
