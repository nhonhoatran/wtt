import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/public-data', () => {
  const read = vi.fn(async () => ({ ok: true }));
  return {
    getArticles: read,
    getArticle: read,
    getBracket: read,
    getEvent: read,
    getEventList: read,
    getGroups: read,
    getHomeContent: read,
    getLiveScore: read,
    getMatch: read,
    getMatches: read,
    getPlayerList: read,
    getPlayerProfile: read,
    getPlayerResults: read,
    getRankingList: read,
    getRankings: read,
    getSchedule: read,
    getSiteConfig: vi.fn(),
    isUrlPart: (value: string) => /^[A-Za-z0-9_-]{1,128}$/.test(value),
  };
});

import { mobileReadRoute } from '../../src/lib/mobile-read-route';
import { getEventList, getMatches, getPlayerProfile, getSiteConfig } from '../../src/lib/public-data';

describe('mobile public read route', () => {
  it('follows merged player slugs without returning a redirect object to the app', async () => {
    vi.mocked(getPlayerProfile)
      .mockResolvedValueOnce({ redirectTo: 'new-slug' })
      .mockResolvedValueOnce({ slug: 'new-slug', name: 'Public name' } as never);
    expect(await mobileReadRoute(['players', 'old-slug'], new URLSearchParams())?.load()).toEqual({
      slug: 'new-slug',
      name: 'Public name',
    });
  });
  it('stops a cyclic player redirect', async () => {
    vi.mocked(getPlayerProfile).mockResolvedValueOnce({ redirectTo: 'old-slug' });
    expect(await mobileReadRoute(['players', 'old-slug'], new URLSearchParams())?.load()).toBeNull();
  });
  it('allows public event search with validated query values', async () => {
    const reader = mobileReadRoute(['events'], new URLSearchParams('q=Hanoi&page=2'));
    expect(reader?.searching).toBe(true);
    expect(await reader?.load()).toEqual({ ok: true });
    expect(getEventList).toHaveBeenCalledWith('?q=Hanoi&page=2', true);
  });

  it.each([
    [['events', '..'], ''],
    [['events'], 'page=1&page=2'],
    [['admin', 'settings'], ''],
    [['events'], 'url=https://evil.test'],
    [['events', 'open'], 'q=x'],
    [['players'], 'q=' + 'x'.repeat(101)],
    [['events', 'open', 'matches', '0'], ''],
    [['events', 'open', 'draws', 'MS'], 'kind=invalid'],
    [['events'], 'q=&q=x'],
    [['events'], 'toString=x'],
    [['events', 'open', 'matches'], 'date=2026-02-30'],
  ] as [string[], string][])('rejects invalid route or query %j %s', (parts, query) => {
    expect(mobileReadRoute(parts, new URLSearchParams(query))).toBeNull();
  });

  it('marks live reads separately for the live poll budget', () => {
    expect(mobileReadRoute(['events', 'open', 'matches', '42', 'live'], new URLSearchParams())?.live).toBe(
      true,
    );
  });

  it('omits operational settings from site metadata', async () => {
    vi.mocked(getSiteConfig).mockResolvedValue({
      siteName: { vi: 'VTTF', en: 'VTTF' },
      display: { logo: null, tagline: null },
      rateLimit: { maxRequests: 123 },
      publicAccountsEnabled: false,
    } as never);
    expect(await mobileReadRoute(['site'], new URLSearchParams())?.load()).toEqual({
      siteName: { vi: 'VTTF', en: 'VTTF' },
      logo: null,
      tagline: null,
    });
  });

  it('passes the selected match state to the existing reader', async () => {
    await mobileReadRoute(['events', 'open', 'matches'], new URLSearchParams('state=live&page=1'))?.load();
    expect(getMatches).toHaveBeenCalledWith('open', '?state=live&page=1', false);
  });
});
