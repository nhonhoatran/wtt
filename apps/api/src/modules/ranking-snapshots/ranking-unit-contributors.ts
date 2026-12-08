export interface StoredUnitContributor {
  playerId: string;
  points: number;
  results: number;
  counted: boolean;
}

/** The frozen contributor JSON is untrusted: each field is checked, no key is spread, anything else is dropped. */
export function storedUnitContributors(raw: unknown): StoredUnitContributor[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredUnitContributor[] = [];
  for (const value of raw) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const { playerId, points, results, counted } = value as Record<string, unknown>;
    if (typeof playerId !== 'string' || typeof points !== 'number' || typeof results !== 'number' || typeof counted !== 'boolean') continue;
    out.push({ playerId, points, results, counted });
  }
  return out;
}

/** Display order of unit rows: rank, then the engine's tie order (fewer players counted, then name). */
export const UNIT_ROW_ORDER = [{ rank: 'asc' }, { playersCounted: 'asc' }, { unitName: 'asc' }, { unitId: 'asc' }] as const;
