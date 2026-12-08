import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allocateGroups, createRng, generateKnockout } from '@kamito/competition-engine';
import { buildBracketReveal, buildGroupReveal } from '../src/pages/draw-reveal/draw-reveal-plan.ts';
import { revealedUpTo } from '../src/pages/draw-reveal/draw-reveal-progress.ts';
import { bracketFromKnockout, groupsFromAllocation } from './draw-reveal-fixtures.mjs';

const makeEntries = (count, seeds, units) =>
  Array.from({ length: count }, (_, i) => ({ id: `e${String(i + 1).padStart(2, '0')}`, seed: i < seeds ? i + 1 : null, pointsAtEntry: 100 - i, unitId: units ? `u${i % units}` : null }));

const board = (plan) => [...revealedUpTo(plan, plan.steps.length)].map(([key, ball]) => `${key}=${ball.entryId}`).sort();

test('group reveal equals the engine allocation for POT_ORDER, SNAKE and SNAKE with units (20 seeds each)', () => {
  let cases = 0;
  for (let n = 0; n < 20; n++) {
    for (const [mode, units, separateByUnit] of [['POT_ORDER', 0, false], ['SNAKE', 0, false], ['SNAKE', 3, true], ['POT_ORDER', 3, true]]) {
      const entries = makeEntries(13, 6, units);
      const allocation = allocateGroups({ entries, groupCount: 4, rng: createRng(`seed-${n}`), mode, separateByUnit });
      const plan = buildGroupReveal(groupsFromAllocation(allocation, entries, { id: `d${n}`, version: n + 1 }));
      const expected = allocation.flatMap((g) => g.members.map((m) => `g:${g.code}:${m.slot}=${m.entryId}`)).sort();
      assert.deepEqual(board(plan), expected);
      assert.equal(new Set(plan.steps.map((b) => b.entryId)).size, 13);
      cases += 1;
    }
  }
  assert.equal(cases, 80);
});

test('knockout reveal equals the engine positions with pins and BYE balance (20 seeds)', () => {
  for (let n = 0; n < 20; n++) {
    const entries = makeEntries(13, 4, 0);
    const draw = generateKnockout({ entries, seedCount: 4, rng: createRng(`ko-${n}`), pins: [{ entryId: 'e03', position: 5 }], balanceByesByHalf: true });
    const plan = buildBracketReveal(bracketFromKnockout(draw, entries, { seedCount: 4, id: `d${n}`, version: n + 1 }));
    const expected = draw.positions.filter((p) => p.entryId).map((p) => `s:${p.section}:${p.position}=${p.entryId}`).sort();
    assert.deepEqual(board(plan), expected);
    assert.equal(plan.fixed.length, draw.byeCount);
    assert.ok(plan.fixed.every((f) => f.label === 'BYE'));
  }
});
