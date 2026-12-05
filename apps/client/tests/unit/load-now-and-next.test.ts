import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicMatchCard, PublicMatchList } from '@kamito/shared';

const getMatches = vi.fn();
vi.mock('../../src/lib/public-data', () => ({ getMatches: (...args: unknown[]) => getMatches(...args) }));

const { loadNowAndNext } = await import('../../src/lib/load-now-and-next');

const card = (matchNo: number) => ({ matchNo }) as unknown as PublicMatchCard;
const list = (...nos: number[]) => ({ items: nos.map(card) }) as unknown as PublicMatchList;
const answer = (live: PublicMatchList | Error, upcoming: PublicMatchList | Error) => {
  getMatches.mockImplementation(async (_slug: string, query: string) => {
    const value = query === '?state=live' ? live : upcoming;
    if (value instanceof Error) throw value;
    return value;
  });
};
const numbers = (matches: PublicMatchCard[]) => matches.map((m) => m.matchNo);

describe('loadNowAndNext', () => {
  beforeEach(() => { getMatches.mockClear(); });

  it('puts live matches first and uses the shared per-state query strings and cache flag', async () => {
    answer(list(1, 2), list(3, 4));
    expect(numbers(await loadNowAndNext('giai-a', 10))).toEqual([1, 2, 3, 4]);
    expect(getMatches.mock.calls).toEqual([['giai-a', '?state=live', false], ['giai-a', '?state=upcoming', false]]);
  });

  it('cuts the merged list to the limit', async () => {
    answer(list(1, 2), list(3, 4));
    expect(numbers(await loadNowAndNext('giai-a', 3))).toEqual([1, 2, 3]);
    expect(await loadNowAndNext('giai-a', 0)).toEqual([]);
  });

  it('treats a failed state as empty and keeps the other', async () => {
    answer(new Error('down'), list(3));
    expect(numbers(await loadNowAndNext('giai-a', 5))).toEqual([3]);
    answer(list(1), new Error('down'));
    expect(numbers(await loadNowAndNext('giai-a', 5))).toEqual([1]);
  });

  it('returns an empty list when both states fail', async () => {
    answer(new Error('live down'), new Error('upcoming down'));
    expect(await loadNowAndNext('giai-a', 5)).toEqual([]);
  });

  it('starts both fetches before a pending limit resolves', async () => {
    answer(list(1), list(2));
    let release: (n: number) => void = () => undefined;
    const pending = loadNowAndNext('giai-a', new Promise<number>((resolve) => { release = resolve; }));
    expect(getMatches).toHaveBeenCalledTimes(2);
    release(1);
    expect(numbers(await pending)).toEqual([1]);
  });
});
