import assert from 'node:assert/strict';
import { test } from 'node:test';
import { manualRanksPayload } from '../src/pages/event-hub/manual-tiebreak-payload.ts';

const row = (entryId, rank, manualRank = null, byLot = false) => ({ entryId, rank, manualRank, byLot, needsManualTiebreak: false });

test('keeps the stored manual order of a block the modal does not show', () => {
  // B and A were ordered by hand (ranks 1-2); C and D are decided by lot (3-4) and are being overridden.
  const standings = [row('B', 1, 1), row('A', 2, 2), row('C', 3, null, true), row('D', 4, null, true)];
  const ranks = manualRanksPayload(standings, [{ entryId: 'C', rank: 4 }, { entryId: 'D', rank: 3 }]);
  assert.deepEqual(ranks, { B: 1, A: 2, C: 4, D: 3 });
});

test('sends only the shown rows when nothing else was ordered by hand', () => {
  const standings = [row('A', 1), row('B', 2, null, true), row('C', 3, null, true)];
  assert.deepEqual(manualRanksPayload(standings, [{ entryId: 'B', rank: 3 }, { entryId: 'C', rank: 2 }]), { B: 3, C: 2 });
});

test('the edited value wins over a stored manual rank of the same entry', () => {
  const standings = [row('A', 1, 1), row('B', 2, 2)];
  assert.deepEqual(manualRanksPayload(standings, [{ entryId: 'A', rank: 2 }, { entryId: 'B', rank: 1 }]), { A: 2, B: 1 });
});
