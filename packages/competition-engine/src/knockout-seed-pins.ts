import { seedTierPositions } from './bracket-regions.js';
import { DrawParamsError, type DrawEntry, type KnockoutDrawWarning, type PositionPin } from './types.js';

export interface SeedPinResult {
  /** Entry id of every seed -> its position after the pins. */
  positions: Map<string, number>;
  warnings: KnockoutDrawWarning[];
}

const invalid = (pin: PositionPin, why: string) => new DrawParamsError('INVALID_PIN', `Pin of ${pin.entryId}: ${why}`, { pinEntryIds: [pin.entryId] });

/**
 * Moves pinned seeds onto their positions after `seedPositions` drew the pattern (no rng, so no pins = the same draw).
 * A seed already standing on the pinned slot takes the pinned seed's pattern slot (a swap); an empty slot just frees the
 * pinned seed's pattern slot for the draw. PIN_OFF_PATTERN when a position is outside the pattern slots of that seed.
 * `seeds` are the seeded entries (seed 1..seedCount); `slots` maps seed number -> pattern position.
 */
export function applySeedPins(params: {
  size: number;
  seeds: readonly DrawEntry[];
  slots: ReadonlyMap<number, number>;
  pins: readonly PositionPin[];
}): SeedPinResult {
  const { size, seeds, slots, pins } = params;
  const positions = new Map(seeds.map((e) => [e.id, slots.get(e.seed as number) as number]));
  const seedOf = new Map(seeds.map((e) => [e.id, e.seed as number]));
  const warnings = new Set<KnockoutDrawWarning>();
  const seenEntries = new Set<string>();
  const seenPositions = new Set<number>();

  for (const pin of pins) {
    const seed = seedOf.get(pin.entryId);
    if (seed === undefined) throw invalid(pin, 'not a seed of this draw');
    if (!Number.isInteger(pin.position) || pin.position < 1 || pin.position > size) throw invalid(pin, `position outside 1..${size}`);
    if (seenEntries.has(pin.entryId)) throw invalid(pin, 'pinned twice');
    if (seenPositions.has(pin.position)) throw invalid(pin, 'two seeds on one position');
    seenEntries.add(pin.entryId);
    seenPositions.add(pin.position);

    const from = positions.get(pin.entryId) as number;
    if (from === pin.position) continue;
    const holder = [...positions].find(([, position]) => position === pin.position)?.[0];
    if (holder !== undefined) positions.set(holder, from);
    positions.set(pin.entryId, pin.position);
    if (!seedTierPositions(size, seed).includes(pin.position)) warnings.add('PIN_OFF_PATTERN');
  }
  return { positions, warnings: [...warnings] };
}
