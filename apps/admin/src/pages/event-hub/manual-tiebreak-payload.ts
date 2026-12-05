import type { GroupStanding } from './draw-types';

/**
 * Body `ranks` of PATCH manual-ranks. The API replaces every manual rank of the group, so the rows the
 * modal does not show keep the manual rank already stored; otherwise another block's hand-made order would be dropped.
 */
export function manualRanksPayload(standings: readonly GroupStanding[], edited: readonly { entryId: string; rank: number | null }[]): Record<string, number | null> {
  const shown = new Set(edited.map((row) => row.entryId));
  const kept = standings.filter((row) => !shown.has(row.entryId) && row.manualRank !== null).map((row) => [row.entryId, row.manualRank] as const);
  return { ...Object.fromEntries(kept), ...Object.fromEntries(edited.map((row) => [row.entryId, row.rank])) };
}
