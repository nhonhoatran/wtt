import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBracketReveal, buildGroupReveal, knockoutSeedTier, RevealPlanError, targetKey } from '../src/pages/draw-reveal/draw-reveal-plan.ts';
import { clampStep, endOfPot, parseStep, potIndexAt, revealedUpTo } from '../src/pages/draw-reveal/draw-reveal-progress.ts';
import { bracketData, entryBrief, groupsData } from './draw-reveal-fixtures.mjs';

/** 4 groups x 3 rows; row 1 holds seeds 1..4, the rest unseeded. */
function potOrderFixture(extra = {}) {
  const groups = ['A', 'B', 'C', 'D'].map((code, g) => ({
    code,
    members: [1, 2, 3].map((slot) => [entryBrief(`${code}${slot}`, `Tên ${code}${slot}`, { seed: slot === 1 ? g + 1 : null, club: `CLB ${code}` }), slot]),
  }));
  return groupsData(groups, extra);
}

const finalBoard = (plan) => [...revealedUpTo(plan, plan.steps.length)].map(([key, ball]) => `${key}=${ball.entryId}`).sort();

test('group pots are the distinct slots ascending and every ball lands on its stored row', () => {
  const data = potOrderFixture();
  const plan = buildGroupReveal(data);
  assert.deepEqual(plan.pots.map((p) => p.title), ['Nhóm bốc 1', 'Nhóm bốc 2', 'Nhóm bốc 3']);
  assert.equal(plan.steps.length, 12);
  const stored = data.groups.flatMap((g) => g.members.map((m) => `g:${g.code}:${m.slot}=${m.entryId}`)).sort();
  assert.deepEqual(finalBoard(plan), stored);
  assert.deepEqual(plan.board, { kind: 'groups', groups: ['A', 'B', 'C', 'D'].map((code) => ({ code, rows: 3 })) });
});

test('seeds are revealed first, seed ascending, inside a pot', () => {
  const plan = buildGroupReveal(potOrderFixture());
  assert.deepEqual(plan.pots[0].balls.map((b) => b.seed), [1, 2, 3, 4]);
  assert.deepEqual(plan.pots[0].balls.map((b) => b.entryId), ['A1', 'B1', 'C1', 'D1']);
});

test('uneven last pot: 13 entries in 4 groups', () => {
  const groups = ['A', 'B', 'C', 'D'].map((code, g) => ({
    code,
    members: [1, 2, 3, ...(g === 0 ? [4] : [])].map((slot) => [entryBrief(`${code}${slot}`, `${code}${slot}`), slot]),
  }));
  const plan = buildGroupReveal(groupsData(groups));
  assert.equal(plan.pots.length, 4);
  assert.equal(plan.pots[3].balls.length, 1);
  assert.equal(plan.board.groups[0].rows, 4);
  assert.equal(plan.board.groups[1].rows, 3);
});

test('same id and version give the same order; a new version reshuffles the unseeded balls only', () => {
  const big = groupsData(
    Array.from({ length: 8 }, (_, g) => ({ code: String.fromCharCode(65 + g), members: [[entryBrief(`u${g}`, `U${g}`), 1]] })),
  );
  const a = buildGroupReveal(big).steps.map((b) => b.entryId);
  assert.deepEqual(buildGroupReveal(big).steps.map((b) => b.entryId), a);
  const orders = new Set();
  for (let version = 2; version < 8; version++) orders.add(buildGroupReveal({ ...big, version }).steps.map((b) => b.entryId).join());
  assert.ok(orders.size > 1, 'version changes the shuffle');
  assert.deepEqual(finalBoard(buildGroupReveal({ ...big, version: 5 })), finalBoard(buildGroupReveal(big)));
});

test('pinned seeds are flagged and the unit or club is the second line', () => {
  const data = groupsData(
    [{ code: 'A', members: [[entryBrief('e1', 'An', { seed: 1, club: ' CLB X ', unit: { id: 'u', code: 'U', name: 'Hà Nội' } }), 1], [entryBrief('e2', 'Bình', { club: 'CLB Y' }), 2], [entryBrief('e3', 'Chi'), 3]] }],
    { pins: [{ entryId: 'e1', group: 'A' }] },
  );
  const [a, b, c] = buildGroupReveal(data).steps;
  assert.equal(a.pinned, true);
  assert.equal(a.subLine, 'Hà Nội');
  assert.equal(b.subLine, 'CLB Y');
  assert.equal(c.subLine, 'Chưa có CLB');
  assert.equal(b.pinned, false);
});

test('knockout seed tiers', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 8, 9, 16, 17].map(knockoutSeedTier).map((t) => `${t.lo}-${t.hi}`), ['1-1', '2-2', '3-4', '3-4', '5-8', '5-8', '9-16', '9-16', '17-32']);
});

function bracket16() {
  const positions = [];
  let n = 0;
  for (let position = 1; position <= 16; position++) {
    const bye = [2, 7, 10].includes(position);
    if (bye) { positions.push({ section: '1', position, source: 'BYE' }); continue; }
    n += 1;
    positions.push({ section: '1', position, source: 'ENTRY', entry: entryBrief(`e${n}`, `VĐV ${n}`, { seed: n <= 5 ? n : null }) });
  }
  return bracketData(positions, { seedCount: 5 });
}

test('knockout pots: seed tiers then unseeded, BYE slots fixed from the start', () => {
  const data = bracket16();
  const plan = buildBracketReveal(data);
  assert.deepEqual(plan.pots.map((p) => p.title), ['Hạt giống số 1', 'Hạt giống số 2', 'Hạt giống 3–4', 'Hạt giống số 5', 'Không hạt giống']);
  assert.equal(plan.steps.length, 13);
  assert.deepEqual(plan.fixed.map((f) => `${f.position}:${f.label}`), ['2:BYE', '7:BYE', '10:BYE']);
  const stored = data.positions.filter((p) => p.entry).map((p) => `s:${p.section}:${p.position}=${p.entry.id}`).sort();
  assert.deepEqual(finalBoard(plan), stored);
});

test('qualifying with two sections keeps one block per section', () => {
  const entries = (s, count) => Array.from({ length: count }, (_, i) => ({ section: s, position: i + 1, source: 'ENTRY', entry: entryBrief(`${s}-${i}`, `${s}-${i}`) }));
  const plan = buildBracketReveal(bracketData([...entries('2', 4), ...entries('1', 4)]));
  assert.deepEqual(plan.board.sections.map((s) => s.section), ['1', '2']);
  assert.equal(plan.pots.length, 1);
  assert.equal(plan.pots[0].title, 'Không hạt giống');
});

test('group-fed main draw has no balls and shows the group places as fixed labels', () => {
  const positions = [1, 2, 3, 4].map((position) => ({ section: '1', position, source: 'GROUP_PLACE' }));
  const matches = [1, 2].map((i) => ({
    id: `m${i}`, roundId: 'r1', orderInRound: i,
    side1Source: { type: 'GROUP_PLACE', group: 'A', place: i }, side2Source: { type: 'GROUP_PLACE', group: 'B', place: i },
  }));
  const plan = buildBracketReveal(bracketData(positions, { rounds: [{ id: 'r1', section: '1', number: 1 }], matches }));
  assert.equal(plan.steps.length, 0);
  assert.deepEqual(plan.fixed.map((f) => f.label), ['Nhất bảng A', 'Nhất bảng B', 'Nhì bảng A', 'Nhì bảng B']);
});

test('two balls on one slot, or one entry twice, is refused', () => {
  const e = entryBrief('e1', 'An');
  assert.throws(() => buildGroupReveal(groupsData([{ code: 'A', members: [[e, 1], [entryBrief('e2', 'B'), 1]] }])), RevealPlanError);
  assert.throws(() => buildGroupReveal(groupsData([{ code: 'A', members: [[e, 1]] }, { code: 'B', members: [[e, 1]] }])), RevealPlanError);
});

test('progress: step 0 shows nothing, the last step everything, out-of-range steps are clamped', () => {
  const plan = buildGroupReveal(potOrderFixture());
  assert.equal(revealedUpTo(plan, 0).size, 0);
  assert.equal(revealedUpTo(plan, 12).size, 12);
  assert.equal(revealedUpTo(plan, 5).size, 5);
  assert.equal(clampStep(plan, 99), 12);
  assert.equal(clampStep(plan, -3), 0);
  assert.equal(parseStep(plan, 'abc'), 0);
  assert.equal(parseStep(plan, null), 0);
  assert.equal(parseStep(plan, '7'), 7);
  assert.equal(parseStep(plan, '7.9'), 7);
});

test('progress: end of pot and the pot shown on the stage', () => {
  const plan = buildGroupReveal(potOrderFixture());
  assert.equal(endOfPot(plan, 0), 4);
  assert.equal(endOfPot(plan, 2), 4);
  assert.equal(endOfPot(plan, 4), 8);
  assert.equal(endOfPot(plan, 12), 12);
  assert.equal(potIndexAt(plan, 0), 0);
  assert.equal(potIndexAt(plan, 3), 0);
  assert.equal(potIndexAt(plan, 4), 1);
  assert.equal(potIndexAt(plan, 5), 1);
  assert.equal(targetKey(plan.steps[0].target), 'g:A:1');
});

test('group finishers seated in the main draw are fixed seats with a name and origin, not balls', () => {
  const matches = [1, 2].map((i) => ({
    id: `m${i}`, roundId: 'r1', orderInRound: i,
    side1Source: { type: 'GROUP_PLACE', group: 'A', place: i }, side2Source: { type: 'GROUP_PLACE', group: 'B', place: i },
  }));
  const refs = [['A', 1], ['B', 1], ['A', 2], ['B', 2]];
  const positions = refs.map(([group, place], i) => ({
    section: '1', position: i + 1, source: 'ENTRY', sourceRef: { type: 'GROUP_PLACE', group, place }, entry: entryBrief(`f${i}`, `Người ${i + 1}`, { seed: null, club: 'CLB' }),
  }));
  const plan = buildBracketReveal(bracketData(positions, { rounds: [{ id: 'r1', section: '1', number: 1 }], matches }));
  assert.equal(plan.steps.length, 0);
  assert.deepEqual(plan.fixed.map((f) => `${f.seated.name} / ${f.label}`), ['Người 1 / Nhất bảng A', 'Người 2 / Nhất bảng B', 'Người 3 / Nhì bảng A', 'Người 4 / Nhì bảng B']);
});

test('qualifier winners stay fixed seats while directly drawn players are still balls', () => {
  const positions = [
    { section: '1', position: 1, source: 'ENTRY', entry: entryBrief('a', 'An', { seed: 1 }) },
    { section: '1', position: 2, source: 'ENTRY', sourceRef: { type: 'QUALIFIER', index: 1 }, entry: entryBrief('q1', 'Q Một') },
    { section: '1', position: 3, source: 'ENTRY', entry: entryBrief('b', 'Bình') },
    { section: '1', position: 4, source: 'ENTRY', sourceRef: { type: 'QUALIFIER', index: 2 }, entry: entryBrief('q2', 'Q Hai') },
  ];
  const plan = buildBracketReveal(bracketData(positions, { seedCount: 1 }));
  assert.deepEqual(plan.steps.map((b) => b.entryId), ['a', 'b']);
  assert.deepEqual(plan.fixed.map((f) => `${f.position}:${f.seated.name}:${f.label}`), ['2:Q Một:Suất vòng loại 1', '4:Q Hai:Suất vòng loại 2']);
});

test('a group with a gap in its slots still gets a row for every ball', () => {
  const plan = buildGroupReveal(groupsData([{ code: 'A', members: [[entryBrief('x', 'X'), 1], [entryBrief('y', 'Y'), 3]] }]));
  assert.equal(plan.board.groups[0].rows, 3);
});
