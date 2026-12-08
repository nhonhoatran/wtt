import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tableLanes } from '../src/pages/event-hub/table-board-model.ts';

const session = {
  tables: [
    { tableId: 't1', code: 'T1', displayName: null, order: 1 },
    { tableId: 't2', code: 'T2', displayName: 'Bàn chính', order: 2 },
  ],
};
const player = (id) => ({ id, fullName: `VĐV ${id}`, club: null });
const match = (matchNo, tableId, orderInSession, status, ids, scheduledAt = null) => ({
  id: `m${matchNo}`, matchNo, tableId, orderInSession, status, scheduledAt,
  side1: { id: `e${matchNo}a`, displayName: 'A', players: [player(ids[0])] },
  side2: { id: `e${matchNo}b`, displayName: 'B', players: [player(ids[1])] },
});
const NOW = new Date('2026-12-01T03:00:00.000Z');
const kinds = (lane) => lane.badges.map((badge) => badge.kind);

test('one lane per table in session order; live, next and then follow the turn order; OFFICIAL is skipped', () => {
  const lanes = tableLanes(session, [
    match(4, 't1', 4, 'SCHEDULED', ['p7', 'p8']),
    match(1, 't1', 1, 'OFFICIAL', ['p1', 'p2']),
    match(3, 't1', 3, 'SCHEDULED', ['p5', 'p6']),
    match(2, 't1', 2, 'LIVE', ['p3', 'p4']),
  ], NOW);
  assert.deepEqual(lanes.map((lane) => [lane.tableId, lane.label]), [['t1', 'T1'], ['t2', 'Bàn chính']]);
  assert.deepEqual(lanes[0].live.map((row) => row.matchNo), [2]);
  assert.equal(lanes[0].next.matchNo, 3);
  assert.equal(lanes[0].then.matchNo, 4);
  assert.deepEqual([lanes[1].live, lanes[1].next, lanes[1].then], [[], null, null]);
});

test('a table without a LIVE match gets the free badge; a LIVE one does not', () => {
  const lanes = tableLanes(session, [match(1, 't1', 1, 'LIVE', ['p1', 'p2'])], NOW);
  assert.deepEqual(lanes[0].badges, []);
  assert.deepEqual(lanes[1].badges, [{ kind: 'free' }]);
});

test('busy badge names the player and the other table', () => {
  const lanes = tableLanes(session, [match(1, 't1', 1, 'LIVE', ['p1', 'p2']), match(2, 't2', 1, 'SCHEDULED', ['p2', 'p9'])], NOW);
  assert.deepEqual(lanes[1].badges[0], { kind: 'busy', playerName: 'VĐV p2', tableLabel: 'T1' });
  assert.equal(kinds(lanes[0]).includes('busy'), false);
});

test('a LIVE match on the same table does not make the player busy', () => {
  const lanes = tableLanes(session, [match(1, 't1', 1, 'LIVE', ['p1', 'p2']), match(2, 't1', 2, 'SCHEDULED', ['p2', 'p9'])], NOW);
  assert.equal(kinds(lanes[0]).includes('busy'), false);
});

test('late is whole minutes past scheduledAt, for the next SCHEDULED match only', () => {
  const lanes = tableLanes(session, [
    match(1, 't1', 1, 'LIVE', ['p1', 'p2'], '2026-12-01T02:00:00.000Z'),
    match(2, 't1', 2, 'SCHEDULED', ['p3', 'p4'], '2026-12-01T02:45:30.000Z'),
    match(3, 't1', 3, 'SCHEDULED', ['p5', 'p6'], '2026-12-01T02:00:00.000Z'),
  ], NOW);
  assert.deepEqual(lanes[0].badges, [{ kind: 'late', minutes: 14 }]);
});

test('not late before the scheduled time, without one, or under a minute', () => {
  for (const at of ['2026-12-01T03:30:00.000Z', null, '2026-12-01T02:59:30.000Z']) {
    assert.equal(kinds(tableLanes(session, [match(1, 't1', 1, 'SCHEDULED', ['p1', 'p2'], at)], NOW)[0]).includes('late'), false);
  }
});

test('a session with no tables yields no lanes', () => {
  assert.deepEqual(tableLanes({ tables: [] }, [match(1, 't1', 1, 'LIVE', ['p1', 'p2'])], NOW), []);
});

test('two LIVE matches on one table are both kept, newest start first, and next/then are unchanged', () => {
  const lanes = tableLanes(session, [
    { ...match(1, 't1', 1, 'LIVE', ['p1', 'p2']), startedAt: '2026-12-01T02:00:00.000Z' },
    { ...match(2, 't1', 2, 'LIVE', ['p3', 'p4']), startedAt: '2026-12-01T02:50:00.000Z' },
    match(3, 't1', 3, 'SCHEDULED', ['p5', 'p6']),
    match(4, 't1', 4, 'SCHEDULED', ['p7', 'p8']),
  ], NOW);
  assert.deepEqual(lanes[0].live.map((row) => row.matchNo), [2, 1]);
  assert.equal(lanes[0].next.matchNo, 3);
  assert.equal(lanes[0].then.matchNo, 4);
  assert.equal(kinds(lanes[0]).includes('free'), false);
});

test('late is off for a session that is not today\'s', () => {
  const lanes = tableLanes(session, [match(1, 't1', 1, 'SCHEDULED', ['p1', 'p2'], '2026-11-29T02:00:00.000Z')], NOW, false);
  assert.equal(kinds(lanes[0]).includes('late'), false);
});

test('finished = the table had matches, none is left to play', () => {
  const lanes = tableLanes(session, [match(1, 't1', 1, 'OFFICIAL', ['p1', 'p2'])], NOW);
  assert.equal(lanes[0].finished, true);
  assert.equal(lanes[1].finished, false);
  assert.equal(tableLanes(session, [match(2, 't1', 1, 'SCHEDULED', ['p1', 'p2'])], NOW)[0].finished, false);
});

test('a truncated list (later turns and unplaced matches missing) still gives usable lanes', () => {
  const lanes = tableLanes(session, [
    match(1, 't1', 1, 'LIVE', ['p1', 'p2']),
    { ...match(2, 't2', null, 'SCHEDULED', ['p3', 'p4']), tableId: null },
    match(3, 't2', 1, 'SCHEDULED', ['p5', 'p6']),
  ], NOW);
  assert.equal(lanes[0].next, null);
  assert.equal(lanes[1].next.matchNo, 3);
  assert.equal(lanes[1].then, null);
});

test('a lane carries the umpire name of its session table, null when unassigned', () => {
  const lanes = tableLanes(
    { tables: [{ ...session.tables[0], umpire: { id: 'u1', name: 'Trọng tài A' } }, { ...session.tables[1], umpire: null }] },
    [],
    NOW,
  );
  assert.deepEqual(lanes.map((lane) => lane.umpireName), ['Trọng tài A', null]);
});

test('a table delay set by the desk shows as a "delay" badge and never changes the lane order', () => {
  const delayed = { tables: [{ tableId: 't1', code: 'T1', displayName: null, order: 1, delayMinutes: 15 }, { tableId: 't2', code: 'T2', displayName: null, order: 2, delayMinutes: 0 }] };
  const lanes = tableLanes(delayed, [match(1, 't1', 1, 'SCHEDULED', ['p1', 'p2']), match(2, 't2', 1, 'SCHEDULED', ['p3', 'p4'])], NOW, false);
  assert.deepEqual(lanes[0].badges.find((badge) => badge.kind === 'delay'), { kind: 'delay', minutes: 15 });
  assert.equal(lanes[1].badges.some((badge) => badge.kind === 'delay'), false);
});
