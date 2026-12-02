import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeKind, ROLE_LABELS } from '../src/layout/menu-groups.ts';

test('operators, umpires and chief referees land on score entry; admin keeps the overview', () => {
  assert.equal(homeKind('ADMIN'), 'dashboard');
  for (const role of ['RESULTS_OPERATOR', 'UMPIRE', 'CHIEF_REFEREE']) assert.equal(homeKind(role), 'results', role);
});

test('official roles have Vietnamese labels', () => {
  assert.equal(ROLE_LABELS.UMPIRE, 'Trọng tài');
  assert.equal(ROLE_LABELS.CHIEF_REFEREE, 'Tổng trọng tài');
});
