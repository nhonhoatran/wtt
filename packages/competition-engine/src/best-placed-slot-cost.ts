import { firstRoundPartner, halfOf, quarterOf } from './bracket-regions.js';
import type { BracketPositionData } from './types.js';

/** Weights: a first-round rematch outweighs a wrong half, which outweighs sharing a quarter with the own group. */
export const CLASH_COST = 1_000_000;
export const WRONG_HALF_COST = 1_000;

export const isBestSlot = (p: BracketPositionData): boolean => p.sourceRef?.type === 'BEST_PLACED';

/** Fixed (GROUP_PLACE) slots of the layout: position -> group and group -> place -> position. */
export interface SlotContext {
  size: number;
  multiGroup: boolean;
  groupAt: Map<number, string>;
  placeAt: Map<string, Map<number, number>>;
}

export function slotContext(positions: readonly BracketPositionData[], size: number, groupCount: number): SlotContext {
  const groupAt = new Map<number, string>();
  const placeAt = new Map<string, Map<number, number>>();
  for (const p of positions) {
    if (p.sourceRef?.type !== 'GROUP_PLACE') continue;
    groupAt.set(p.position, p.sourceRef.group);
    const places = placeAt.get(p.sourceRef.group) ?? new Map<number, number>();
    if (!places.has(p.sourceRef.place)) places.set(p.sourceRef.place, p.position);
    placeAt.set(p.sourceRef.group, places);
  }
  return { size, multiGroup: groupCount > 1, groupAt, placeAt };
}

export interface SlotCost {
  clash: number;
  halves: number;
  quarters: number;
}

/** Rule breaks of putting an entry of `group` into the best slot `position` (place `place`): rematch, half rule, quarter sharing. */
export function slotCost(ctx: SlotContext, group: string, position: number, place: number): SlotCost {
  const clash = ctx.multiGroup && ctx.groupAt.get(firstRoundPartner(position)) === group ? 1 : 0;
  const at = (k: number): number | undefined => (k === place ? position : ctx.placeAt.get(group)?.get(k));
  const [p1, p2, p3, p4] = [1, 2, 3, 4].map(at);
  const same = (a?: number, b?: number) => a !== undefined && b !== undefined && halfOf(a, ctx.size) === halfOf(b, ctx.size);
  const differ = (a?: number, b?: number) => a !== undefined && b !== undefined && halfOf(a, ctx.size) !== halfOf(b, ctx.size);
  let halves = 0;
  if ((place === 1 || place === 2) && same(p1, p2)) halves++;
  if ((place === 2 || place === 3) && differ(p2, p3)) halves++;
  if ((place === 1 || place === 4) && differ(p1, p4)) halves++;
  let quarters = 0;
  if (ctx.size >= 8) {
    for (const other of ctx.placeAt.get(group)?.values() ?? []) {
      if (quarterOf(other, ctx.size) === quarterOf(position, ctx.size)) quarters++;
    }
  }
  return { clash, halves, quarters };
}

export const weighted = (c: SlotCost): number => c.clash * CLASH_COST + c.halves * WRONG_HALF_COST + c.quarters;
