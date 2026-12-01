import { isValidCacheTag } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { CACHE_TAGS } from './cache-tags.js';

const context = { eventSlug: 'giai-2026', subEventCode: 'MS', matchNos: [5, 9], isGroupMatch: false, playerSlugs: ['nguyen-a', 'tran-b'] };

describe('match lifecycle cache tags', () => {
  it.each(['match.start', 'match.unStart', 'match.saveProgress'] as const)('%s refreshes the match pages, the strip and every player but not the event header', (key) => {
    const tags = CACHE_TAGS[key](context);
    expect(tags).toEqual([
      'schedule-giai-2026',
      'draw-giai-2026-MS',
      'match-giai-2026-5',
      'match-giai-2026-9',
      'results-strip',
      'player-nguyen-a',
      'player-tran-b',
    ]);
    expect(tags).not.toContain('event-giai-2026');
    expect(tags.every(isValidCacheTag)).toBe(true);
  });

  it('save-progress covers everything start covers, also for a group match', () => {
    const group = { ...context, isGroupMatch: true };
    const start = CACHE_TAGS['match.start'](group);
    expect(start).toContain('groups-giai-2026-MS');
    expect(CACHE_TAGS['match.saveProgress'](group)).toEqual(expect.arrayContaining(start));
  });

  it.each(['match.confirm', 'match.amend', 'match.reopen'] as const)('%s keeps the event header tag because the OFFICIAL counts change', (key) => {
    expect(CACHE_TAGS[key](context)).toContain('event-giai-2026');
  });

  it.each(['match.amend', 'match.reopen'] as const)('%s also refreshes the results strip and the groups tag of a group match', (key) => {
    const tags = CACHE_TAGS[key]({ ...context, isGroupMatch: true });
    expect(tags).toContain('results-strip');
    expect(tags).toContain('groups-giai-2026-MS');
    expect(tags).toContain('match-giai-2026-9');
    expect(tags).toContain('player-tran-b');
  });

  it('a schedule write also refreshes the pages of the players on the moved matches', () => {
    const tags = CACHE_TAGS['schedule.update']({ eventSlug: 'giai-2026', matchNos: [5], subEventCodes: ['MS'], playerSlugs: ['nguyen-a', 'p-1234'] });
    expect(tags).toEqual(expect.arrayContaining(['schedule-giai-2026', 'match-giai-2026-5', 'player-nguyen-a', 'player-p-1234']));
    expect(tags.every(isValidCacheTag)).toBe(true);
  });

  it('a created player refreshes the players list, not the players catch-all', () => {
    const tags = CACHE_TAGS['player.create']({ playerSlugs: ['nguyen-a'], events: [] });
    expect(tags).toEqual(['players-list', 'player-nguyen-a']);
    expect(tags).not.toContain('players');
  });
});
