import {
  DrawParamsError,
  groupCodes,
  groupPinWarnings,
  seedTierPositions,
  type DrawEntry,
  type GroupPin,
  type GroupSeedingMode,
  type PositionPin,
  type SeedPin,
} from '@kamito/competition-engine';
import type { DrawKind } from '@kamito/db';
import { engineToHttp, invalid } from './draw-errors.js';

export interface PinContext {
  kind: DrawKind;
  /** Group-fed MAIN: its seeds are group winners, nothing to pin. */
  groupFed: boolean;
  entries: readonly DrawEntry[];
  /** Effective seed count (MAIN: seeds 1..seedCount are the pinnable ones). */
  seedCount: number;
  /** MAIN: bracket size of the preview. */
  size: number | null;
  /** GROUP: effective group count. */
  groupCount: number | null;
  groupSeedingMode: GroupSeedingMode | null;
}

export interface ResolvedPins {
  /** Null = nothing pinned (stored as NULL). */
  pins: SeedPin[] | null;
  warnings: string[];
}

const pinsInvalid = (fields: Record<string, string>) => invalid('INVALID_PIN', 'Có hạt giống được ghim không hợp lệ.', { fields });

function isSeed(entry: DrawEntry, ctx: PinContext): boolean {
  if (entry.seed == null) return false;
  return ctx.kind === 'GROUP' || (entry.seed >= 1 && entry.seed <= ctx.seedCount);
}

function placeError(pin: SeedPin, ctx: PinContext, codes: readonly string[], positions: Set<number>): string | null {
  if (ctx.kind === 'GROUP') return 'group' in pin && codes.includes(pin.group) ? null : `Không có bảng ${'group' in pin ? pin.group : pin.position}`;
  const size = ctx.size ?? 0;
  if (!('position' in pin) || pin.position > size) return `Vị trí ngoài nhánh (1–${size})`;
  if (positions.has(pin.position)) return 'Hai hạt giống cùng một vị trí';
  positions.add(pin.position);
  return null;
}

/** GROUP + SNAKE: the engine knows whether a group overflows; its INVALID_PIN becomes field errors on those pins. */
function groupWarnings(pins: readonly GroupPin[], ctx: PinContext): string[] {
  try {
    return groupPinWarnings({ entries: ctx.entries, groupCount: ctx.groupCount ?? 0, pins });
  } catch (error) {
    if (!(error instanceof DrawParamsError) || error.code !== 'INVALID_PIN') throw engineToHttp(error);
    const blamed = new Set(error.details.pinEntryIds ?? []);
    const fields: Record<string, string> = {};
    pins.forEach((pin, i) => {
      if (blamed.has(pin.entryId)) fields[`pins.${i}`] = `Bảng ${pin.group} vượt số VĐV vì ghim quá nhiều hạt giống`;
    });
    throw pinsInvalid(fields);
  }
}

function mainWarnings(pins: readonly PositionPin[], entries: ReadonlyMap<string, DrawEntry>, size: number): string[] {
  const off = pins.some((pin) => !seedTierPositions(size, entries.get(pin.entryId)?.seed as number).includes(pin.position));
  return off ? ['PIN_OFF_PATTERN'] : [];
}

/**
 * Checks the requested pins against the resolved draw (entries, seed count, bracket size or groups) before anything is drawn.
 * 422 PINS_NOT_SUPPORTED (QUALIFYING, group-fed MAIN), PINS_REQUIRE_SNAKE (GROUP without SNAKE) or INVALID_PIN with
 * `fields["pins.<i>"]`. Returns the pins to store and their warnings (PIN_OFF_PATTERN, PIN_OUTSIDE_TIER).
 */
export function resolvePins(requested: readonly SeedPin[] | undefined, ctx: PinContext): ResolvedPins {
  if (!requested || requested.length === 0) return { pins: null, warnings: [] };
  if (ctx.kind === 'QUALIFYING' || ctx.groupFed) throw invalid('PINS_NOT_SUPPORTED', 'Nhánh này không ghim hạt giống được.');
  if (ctx.kind === 'GROUP' && ctx.groupSeedingMode !== 'SNAKE') throw invalid('PINS_REQUIRE_SNAKE', 'Ghim vào bảng chỉ dùng với cách xếp Rắn (ITTF).');

  const byId = new Map(ctx.entries.map((e) => [e.id, e]));
  const codes = ctx.kind === 'GROUP' ? groupCodes(ctx.groupCount ?? 1) : [];
  const seenEntries = new Set<string>();
  const seenPositions = new Set<number>();
  const fields: Record<string, string> = {};
  requested.forEach((pin, i) => {
    const entry = byId.get(pin.entryId);
    let error: string | null;
    if (!entry) error = 'VĐV không có trong danh sách bốc thăm';
    else if (!isSeed(entry, ctx)) error = 'Chỉ ghim được hạt giống';
    else if (seenEntries.has(pin.entryId)) error = 'VĐV được ghim hai lần';
    else error = placeError(pin, ctx, codes, seenPositions);
    seenEntries.add(pin.entryId);
    if (error) fields[`pins.${i}`] = error;
  });
  if (Object.keys(fields).length > 0) throw pinsInvalid(fields);

  const pins = [...requested];
  const warnings = ctx.kind === 'GROUP' ? groupWarnings(pins as GroupPin[], ctx) : mainWarnings(pins as PositionPin[], byId, ctx.size ?? 0);
  return { pins, warnings };
}
