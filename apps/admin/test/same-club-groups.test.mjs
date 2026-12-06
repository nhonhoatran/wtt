import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conflictTagLabel, findSameClubGroups, sameClubSummary } from '../src/pages/event-hub/same-club-groups.ts';

const entry = (id, ...clubs) => ({
  id,
  displayName: `Entry ${id}`,
  players: clubs.map((club, index) => ({ id: `${id}-${index}`, fullName: `P ${id}${index}`, club })),
});
const group = (code, ...entries) => ({ id: `g${code}`, code, members: entries.map((item) => ({ entryId: item.id, slot: 1, entry: item })) });

test('flags two entries of the same club ignoring case, accents and spacing', () => {
  const result = findSameClubGroups([group('C', entry('1', 'CLB Sao Vàng'), entry('2', ' clb  sao vang '), entry('3', 'CLB Biển Xanh'))]);
  assert.equal(result.length, 1);
  assert.equal(result[0].groupCode, 'C');
  assert.equal(result[0].club, 'CLB Sao Vàng');
  assert.deepEqual(result[0].entries.map((item) => item.id), ['1', '2']);
  assert.equal(sameClubSummary(result), 'Bảng C có 2 VĐV cùng CLB (CLB Sao Vàng)');
});

test('ignores blank or missing clubs', () => {
  assert.deepEqual(findSameClubGroups([group('A', entry('1', null), entry('2', null), entry('3', '  '), entry('4', ''))]), []);
});

test('a doubles pair from one club is not a conflict, two pairs sharing a club are', () => {
  assert.deepEqual(findSameClubGroups([group('A', entry('1', 'Sao Vàng', 'Sao Vàng'), entry('2', 'Biển Xanh', 'Biển Xanh'))]), []);
  const result = findSameClubGroups([group('A', entry('1', 'Sao Vàng', 'Biển Xanh'), entry('2', 'Biển Xanh', 'Tây Đô'))]);
  assert.equal(result.length, 1);
  assert.equal(result[0].club, 'Biển Xanh');
});

test('the same club in different groups is fine and a swap removes the conflict', () => {
  assert.deepEqual(findSameClubGroups([group('A', entry('1', 'X')), group('B', entry('2', 'X'))]), []);
  assert.equal(findSameClubGroups([group('A', entry('1', 'X'), entry('2', 'x'))]).length, 1);
  assert.deepEqual(findSameClubGroups([group('A', entry('1', 'X'), entry('3', 'Y')), group('B', entry('2', 'x'))]), []);
});

const withUnit = (item, unit) => ({ ...item, unit });
const unit = (id, name) => ({ id, code: id.toUpperCase(), name });

test('entries sharing a registered unit are flagged by unit, even when their clubs differ', () => {
  const hanoi = unit('hn', 'Hà Nội');
  const result = findSameClubGroups([group('B', withUnit(entry('1', 'CLB A'), hanoi), withUnit(entry('2', 'CLB B'), hanoi), withUnit(entry('3', 'CLB A'), unit('qd', 'Quân đội')))]);
  assert.equal(result.length, 1);
  assert.equal(result[0].by, 'unit');
  assert.equal(result[0].club, 'Hà Nội');
  assert.deepEqual(result[0].entries.map((item) => item.id), ['1', '2']);
  assert.equal(sameClubSummary(result), 'Bảng B có 2 VĐV cùng đơn vị (Hà Nội)');
});

test('an entry with a unit is not compared by club; entries without a unit keep the club rule', () => {
  assert.deepEqual(findSameClubGroups([group('A', withUnit(entry('1', 'Sao Vàng'), unit('hn', 'Hà Nội')), withUnit(entry('2', 'Sao Vàng'), unit('qd', 'Quân đội')))]), []);
  const mixed = findSameClubGroups([group('A', withUnit(entry('1', 'Sao Vàng'), unit('hn', 'Hà Nội')), entry('2', 'Sao Vàng'), entry('3', 'sao vang'))]);
  assert.equal(mixed.length, 1);
  assert.equal(mixed[0].by, 'club');
  assert.deepEqual(mixed[0].entries.map((item) => item.id), ['2', '3']);
  assert.equal(sameClubSummary(mixed), 'Bảng A có 2 VĐV cùng CLB (Sao Vàng)');
});

test('a null unit and a unit in different groups are not conflicts', () => {
  const hanoi = unit('hn', 'Hà Nội');
  assert.deepEqual(findSameClubGroups([group('A', withUnit(entry('1', null), null), withUnit(entry('2', null), null)), group('B', withUnit(entry('3'), hanoi)), group('C', withUnit(entry('4'), hanoi))]), []);
});

test('the tag text follows how the flagged entries were compared', () => {
  assert.equal(conflictTagLabel([true, true]), 'Trùng đơn vị');
  assert.equal(conflictTagLabel([false, false]), 'Trùng CLB');
  assert.equal(conflictTagLabel([true, false]), 'Trùng đơn vị / CLB');
  assert.equal(conflictTagLabel([]), 'Trùng CLB');
});
