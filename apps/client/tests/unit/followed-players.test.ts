import { describe, expect, it } from 'vitest';
import { FOLLOWED_STORAGE_KEY, MAX_FOLLOWED, readFollowed, refreshFollowedName, toggleFollowed, type FollowStorage } from '../../src/lib/followed-players';

const memory = (initial?: string): FollowStorage & { raw: () => string | null } => {
  let value = initial ?? null;
  return { getItem: () => value, setItem: (_key, next) => { value = next; }, raw: () => value };
};
const throwing: FollowStorage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };

describe('followed players storage', () => {
  it('adds a player first and removes it on the second toggle', () => {
    const storage = memory();
    expect(toggleFollowed(storage, { slug: 'a', name: 'An' })).toEqual([{ slug: 'a', name: 'An' }]);
    expect(toggleFollowed(storage, { slug: 'b', name: 'Binh' }).map((p) => p.slug)).toEqual(['b', 'a']);
    expect(toggleFollowed(storage, { slug: 'a', name: 'An' }).map((p) => p.slug)).toEqual(['b']);
    expect(readFollowed(storage).map((p) => p.slug)).toEqual(['b']);
  });

  it('drops the oldest follow beyond the cap', () => {
    const storage = memory();
    for (let i = 0; i < MAX_FOLLOWED + 3; i++) toggleFollowed(storage, { slug: `p${i}`, name: `P${i}` });
    const list = readFollowed(storage);
    expect(list).toHaveLength(MAX_FOLLOWED);
    expect(list[0]!.slug).toBe(`p${MAX_FOLLOWED + 2}`);
    expect(list.map((p) => p.slug)).not.toContain('p0');
  });

  it('reads malformed, foreign-shaped or duplicated data as a clean list', () => {
    expect(readFollowed(memory('{not json'))).toEqual([]);
    expect(readFollowed(memory('{"slug":"a"}'))).toEqual([]);
    expect(readFollowed(memory(JSON.stringify([{ slug: 'a', name: 'An', extra: 1 }, { slug: 5 }, null, { slug: 'a', name: 'Again' }, { slug: '', name: 'x' }]))))
      .toEqual([{ slug: 'a', name: 'An' }]);
    const storage = memory('garbage');
    expect(toggleFollowed(storage, { slug: 'a', name: 'An' })).toEqual([{ slug: 'a', name: 'An' }]);
    expect(JSON.parse(storage.raw()!)).toEqual([{ slug: 'a', name: 'An' }]);
    expect(FOLLOWED_STORAGE_KEY).toBe('kamito.followedPlayers');
  });

  it('does nothing, and does not throw, when storage is missing or blocked', () => {
    expect(readFollowed(null)).toEqual([]);
    expect(readFollowed(throwing)).toEqual([]);
    expect(toggleFollowed(null, { slug: 'a', name: 'An' })).toEqual([]);
    expect(toggleFollowed(throwing, { slug: 'a', name: 'An' })).toEqual([]);
  });
});

describe('refreshFollowedName', () => {
  it('rewrites the stored name of a followed player in place, and ignores others', () => {
    const storage = memory();
    toggleFollowed(storage, { slug: 'a', name: 'Old' });
    toggleFollowed(storage, { slug: 'b', name: 'Binh' });
    refreshFollowedName(storage, { slug: 'a', name: 'New' });
    expect(readFollowed(storage)).toEqual([{ slug: 'b', name: 'Binh' }, { slug: 'a', name: 'New' }]);
    refreshFollowedName(storage, { slug: 'zz', name: 'Nobody' });
    expect(readFollowed(storage)).toHaveLength(2);
    expect(() => refreshFollowedName(throwing, { slug: 'a', name: 'x' })).not.toThrow();
    expect(() => refreshFollowedName(null, { slug: 'a', name: 'x' })).not.toThrow();
  });
});
