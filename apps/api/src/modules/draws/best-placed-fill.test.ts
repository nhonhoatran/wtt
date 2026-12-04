import type { BracketPositionData } from '@kamito/competition-engine';
import { describe, expect, it } from 'vitest';
import { toErrorBody } from '../../common/filters/http-exception.filter.js';
import type { BestPlacedTable } from '../groups/best-placed-loader.js';
import { fillBestPlaced } from './best-placed-fill.js';

const slot = (position: number, index: number): BracketPositionData => ({
  section: 1,
  position,
  source: 'BEST_PLACED',
  sourceRef: { type: 'BEST_PLACED', place: 2, index },
});

describe('fillBestPlaced BEST_PLACED_SHORT', () => {
  it('reaches the API error body with slots and candidates', () => {
    // Two reserved slots that face each other and no candidate: one cannot turn into a BYE without meeting the other.
    const table = { place: 2, slots: 2, result: { rows: [] }, groups: [], undecidedGroups: [] } as unknown as BestPlacedTable;
    let thrown: unknown;
    try {
      fillBestPlaced({ positions: [slot(1, 1), slot(2, 2)], table, groupCodes: ['A', 'B'], placementSeed: 's' });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeDefined();
    const { status, body } = toErrorBody(thrown);
    expect(status).toBe(409);
    expect(body.error).toMatchObject({ code: 'BEST_PLACED_SHORT', slots: 2, candidates: 0 });
    expect(body.error.message).toContain('hạng 2');
  });
});
