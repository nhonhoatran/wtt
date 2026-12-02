import { can } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { viewerCanEnter } from './match-people.js';

describe('viewerCanEnter', () => {
  it('is false without a viewer', () => {
    expect(viewerCanEnter(null, 'u1')).toBe(false);
  });

  it('lets staff roles enter any match, even one without an umpire', () => {
    expect(viewerCanEnter({ id: 'a', role: 'ADMIN' }, null)).toBe(true);
    expect(viewerCanEnter({ id: 'o', role: 'RESULTS_OPERATOR' }, 'u1')).toBe(true);
  });

  it('lets an umpire enter only the match they umpire, and only while the role holds matches.update', () => {
    expect(viewerCanEnter({ id: 'u1', role: 'UMPIRE' }, 'u1')).toBe(can('UMPIRE', 'matches', 'update'));
    expect(viewerCanEnter({ id: 'u1', role: 'UMPIRE' }, 'u2')).toBe(false);
    expect(viewerCanEnter({ id: 'u1', role: 'UMPIRE' }, null)).toBe(false);
  });
});
