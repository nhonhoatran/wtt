import { assignBestPlaced, createRng, firstRoundPartner, type BracketPositionData } from '@kamito/competition-engine';
import type { BestPlacedTable } from '../groups/best-placed-loader.js';
import { conflict, runEngine } from './draw-errors.js';

export const FIRST_ROUND_REMATCH = 'FIRST_ROUND_REMATCH';

export interface BestPlacedFill {
  positions: BracketPositionData[];
  /** Audit rows of the seated entries, best first. */
  bestPlaced: { entryId: string; group: string; rank: number; byLot: boolean }[];
  exchanges: { from: number; to: number }[];
  firstRoundClashes: number;
  /** Reserved slots that became BYE because fewer eligible entries are left than slots. */
  spareSlots: number;
}

const isBest = (p: BracketPositionData): boolean => p.sourceRef?.type === 'BEST_PLACED';

/** Hands every best-placed slot back as an empty placeholder, so a refill never keeps a stale seat. */
const resetSeats = (positions: readonly BracketPositionData[]): BracketPositionData[] =>
  positions.map((p) => (isBest(p) && p.entryId ? { section: p.section, position: p.position, source: 'BEST_PLACED' as const, sourceRef: p.sourceRef } : p));

/** Turns `count` reserved slots into BYE, never one that would face another BYE (existing or chosen). */
function spareToBye(positions: readonly BracketPositionData[], count: number, table: BestPlacedTable): BracketPositionData[] {
  const byes = new Set(positions.filter((p) => p.source === 'BYE').map((p) => p.position));
  const chosen = new Set<number>();
  for (const slot of positions.filter(isBest).sort((a, b) => b.position - a.position)) {
    if (chosen.size === count) break;
    const partner = firstRoundPartner(slot.position);
    if (!byes.has(partner) && !chosen.has(partner)) chosen.add(slot.position);
  }
  if (chosen.size < count) {
    const candidates = table.result.rows.length;
    throw conflict('BEST_PLACED_SHORT', `Không đủ VĐV hạng ${table.place} tốt nhất để lấp ${table.slots} suất (còn ${candidates}) và không thể bỏ trống thêm suất nào mà không gặp suất trống khác`, {
      slots: table.slots,
      candidates,
    });
  }
  return positions.map((p) => (chosen.has(p.position) ? { section: p.section, position: p.position, source: 'BYE' as const } : p));
}

/**
 * Seats the selected best-placed entries into the BEST_PLACED slots (call before the group places are filled, so the
 * one allowed exchange can still move placeholders). `allowExchange` only on a first placement: no group slot holds an entry yet.
 */
export function fillBestPlaced(input: { positions: readonly BracketPositionData[]; table: BestPlacedTable; groupCodes: readonly string[]; placementSeed: string }): BestPlacedFill {
  const { table, groupCodes } = input;
  let positions = resetSeats(input.positions);
  const slots = positions.filter(isBest).length;
  const selected = table.result.rows.filter((r) => r.selected).slice(0, slots);
  const spareSlots = slots - selected.length;
  if (spareSlots > 0) positions = spareToBye(positions, spareSlots, table);
  if (selected.length === 0) return { positions, bestPlaced: [], exchanges: [], firstRoundClashes: 0, spareSlots };

  const allowExchange = !positions.some((p) => p.sourceRef?.type === 'GROUP_PLACE' && p.entryId);
  const assigned = runEngine(() =>
    assignBestPlaced({
      positions,
      size: positions.length,
      groupCodes,
      entries: selected.map((r) => ({ entryId: r.entryId, group: r.group })),
      rng: createRng(input.placementSeed),
      allowExchange,
    }),
  );
  return {
    positions: assigned.positions,
    bestPlaced: selected.map((r) => ({ entryId: r.entryId, group: r.group, rank: r.rank, byLot: r.byLot })),
    exchanges: assigned.exchanges,
    firstRoundClashes: assigned.firstRoundClashes,
    spareSlots,
  };
}
