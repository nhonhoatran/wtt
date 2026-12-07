import { bracketSize, partnerPosition } from './bracket-size.js';
import { allocateByePositions } from './bye-allocation.js';
import { deriveMatches } from './derive-matches.js';
import { applySeedPins } from './knockout-seed-pins.js';
import { knockoutUnitCost, separateSeedTiers, spreadInBracket } from './knockout-unit-separation.js';
import { seedPositions } from './seed-positions.js';
import type { Rng } from './seeded-random.js';
import { DrawParamsError, type BracketPositionData, type DrawEntry, type KnockoutDraw, type PositionPin, type RoundStyle } from './types.js';

export interface KnockoutParams {
  entries: readonly DrawEntry[];
  /** Entries with seed 1..seedCount are placed by the seeding pattern; others are drawn. */
  seedCount: number;
  /** Main-draw slots Q1..Qk waiting for qualifiers. */
  qualifierSlots?: number;
  rng: Rng;
  scopeKey?: string;
  section?: number;
  roundStyle?: RoundStyle;
  /** Seeds placed on a chosen position before the draw; the other seeds and entries are drawn around them. */
  pins?: readonly PositionPin[];
  /** Seed tiers from 3-4 on and the unseeded draw keep entries of one unit apart as long as possible. */
  separateByUnit?: boolean;
  /** BYEs per half differ by at most one (ITTF); off = BYEs follow the seed order only. */
  balanceByesByHalf?: boolean;
}

function collectSeeds(entries: readonly DrawEntry[], seedCount: number): DrawEntry[] {
  const seeded = entries
    .filter((e) => e.seed != null && e.seed >= 1 && e.seed <= seedCount)
    .sort((a, b) => (a.seed as number) - (b.seed as number));
  for (let i = 1; i < seeded.length; i++) {
    if (seeded[i]?.seed === seeded[i - 1]?.seed) {
      throw new DrawParamsError('INVALID_SEED', `Seed ${seeded[i]?.seed} is assigned to more than one entry`);
    }
  }
  return seeded;
}

export function generateKnockout(params: KnockoutParams): KnockoutDraw {
  const { entries, seedCount, rng, scopeKey = 'S1', section = 1, roundStyle = 'MAIN', separateByUnit = false } = params;
  const qualifierSlots = params.qualifierSlots ?? 0;
  const total = entries.length + qualifierSlots;
  if (total < 2) throw new DrawParamsError('NOT_ENOUGH_ENTRIES', 'A draw needs at least 2 participants');
  if (new Set(entries.map((e) => e.id)).size !== entries.length) {
    throw new DrawParamsError('INVALID_PARAMS', 'Duplicate entry in draw');
  }
  const size = bracketSize(total);
  const byeCount = size - total;
  if (byeCount > entries.length) {
    throw new DrawParamsError('NOT_ENOUGH_ENTRIES', 'Too many qualifier slots: not enough entries to face every BYE');
  }
  if (seedCount < 0 || seedCount > Math.max(1, size / 2)) {
    throw new DrawParamsError('INVALID_SEED', `Seed count ${seedCount} is too large for a bracket of ${size}`);
  }

  const seeds = collectSeeds(entries, seedCount);
  const seedSlots = seedPositions(size, seedCount, rng);
  const placed = new Map<number, BracketPositionData>();
  const place = (position: number, data: Omit<BracketPositionData, 'section' | 'position'>) =>
    placed.set(position, { section, position, ...data });

  // Pins and unit separation only move seeds after the pattern draw, so with both off the rng calls are the original ones.
  const pins = params.pins ?? [];
  const pinned = pins.length > 0 ? applySeedPins({ size, seeds, slots: seedSlots, pins }) : null;
  const seedAt = pinned?.positions ?? new Map(seeds.map((e) => [e.id, seedSlots.get(e.seed as number) as number]));
  if (separateByUnit) separateSeedTiers({ seeds, positions: seedAt, pinned: new Set(pins.map((p) => p.entryId)), size, rng });

  const seedOrder: number[] = [];
  for (const entry of seeds) {
    const position = seedAt.get(entry.id) as number;
    place(position, { source: 'ENTRY', entryId: entry.id });
    seedOrder.push(position);
  }

  // Balanced: a half takes at most ceil(byes / 2), so a BYE passes to the next seed of the short half.
  const cap = params.balanceByesByHalf ? { maxPerHalf: Math.ceil(byeCount / 2) } : {};
  const byes = allocateByePositions({ size, byeCount, seedOrder, occupied: new Set(placed.keys()), rng, ...cap });
  for (const position of byes) place(position, { source: 'BYE' });

  const free = () => Array.from({ length: size }, (_, i) => i + 1).filter((p) => !placed.has(p));
  const qualifierCandidates = rng.shuffle(free().filter((p) => placed.get(partnerPosition(p))?.source !== 'BYE'));
  if (qualifierCandidates.length < qualifierSlots) {
    throw new DrawParamsError('CANNOT_PLACE', 'No room for qualifier slots away from BYEs');
  }
  qualifierCandidates.slice(0, qualifierSlots).forEach((position, i) => {
    place(position, { source: 'QUALIFIER', sourceRef: { type: 'QUALIFIER', index: i + 1 } });
  });

  const seededIds = new Set(seeds.map((e) => e.id));
  const unseeded = entries.filter((e) => !seededIds.has(e.id));
  const unitOf = new Map(entries.map((e) => [e.id, e.unitId ?? null]));
  if (separateByUnit) {
    const assigned = spreadInBracket({
      items: unseeded.map((e) => ({ id: e.id, unit: e.unitId ?? null })),
      slots: free(),
      placed: [...placed.values()].map((p): [number, string | null] => [p.position, p.entryId ? (unitOf.get(p.entryId) ?? null) : null]),
      size,
      rng,
    });
    unseeded.forEach((entry, i) => place(assigned[i] as number, { source: 'ENTRY', entryId: entry.id }));
  } else {
    const drawn = rng.shuffle(unseeded);
    free().forEach((position, i) => place(position, { source: 'ENTRY', entryId: (drawn[i] as DrawEntry).id }));
  }

  const positions = [...placed.values()].sort((a, b) => a.position - b.position);
  const draw: KnockoutDraw = { size, byeCount, positions, ...deriveMatches({ positions, size, scopeKey, section, roundStyle }) };
  if (pinned && pinned.warnings.length > 0) draw.warnings = pinned.warnings;
  if (separateByUnit) draw.unitCost = knockoutUnitCost(positions, size, (id) => unitOf.get(id)).cost;
  return draw;
}
