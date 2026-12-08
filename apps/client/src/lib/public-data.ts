import { cache } from 'react';
import {
  publicCacheTags as tags,
  PUBLIC_URL_PART_PATTERN,
  type PublicBracket,
  type PublicLiveScore,
  type PublicEntryList,
  type PublicEventCalendar,
  type PublicEventDetail,
  type PublicEventInfo,
  type PublicEventList,
  type PublicGroups,
  type PublicMatchDetail,
  type PublicMatchList,
  type PublicResultsStrip,
  type PublicSchedule,
  type PublicTeamPage,
  type PublicSiteConfig,
  type PublicSitemap,
  type PublicRankingOverview,
  type PublicRankingList,
  type PublicUnitRankingList,
  type PublicPlayerList,
  type PublicPlayerProfile,
  type PublicPlayerRedirect,
  type PublicPlayerResults,
  type PublicPlayerUpcoming,
  type PublicEventRankingPoints,
  type PublicArticle,
  type PublicArticleList,
  type PublicVideo,
  type PublicVideoList,
  type PublicStaticPage,
  type PublicFooter,
  type PublicHome,
  type PublicEventContent,
} from '@kamito/shared';
import { publicGet } from './api-client';

/** URL parts that cannot form a cache tag or an API path are a 404 before any API call. */
export const isUrlPart = (value: string) => PUBLIC_URL_PART_PATTERN.test(value);

// The fetch carries a timeout signal, which disables Next's fetch memoization; cache() dedupes metadata + page.
export const getEventList = cache((query: string, searching: boolean) =>
  publicGet<PublicEventList>(`/events${query}`, { tags: [tags.events(), tags.settings()], policy: searching ? 'none' : 'standard' }),
);

export const getEventCalendar = cache((query: string) =>
  publicGet<PublicEventCalendar>(`/events/calendar${query}`, { tags: [tags.events()], policy: 'standard' }),
);

export const getEvent = cache((slug: string) => publicGet<PublicEventDetail>(`/events/${slug}`, { tags: [tags.event(slug), tags.players()], policy: 'matchday' }));

export const getEventInfo = cache((slug: string) => publicGet<PublicEventInfo>(`/events/${slug}/info`, { tags: [tags.event(slug)], policy: 'standard' }));

export const getSchedule = cache((slug: string, query = '') =>
  publicGet<PublicSchedule>(`/events/${slug}/schedule${query}`, { tags: [tags.schedule(slug), tags.event(slug), tags.players(), tags.settings()], policy: 'matchday' }),
);

export const getMatches = cache((slug: string, query: string, searching: boolean) =>
  publicGet<PublicMatchList>(`/events/${slug}/matches${query}`, {
    tags: [tags.schedule(slug), tags.players(), tags.settings()],
    policy: searching ? 'none' : 'matchday',
  }),
);

export const getMatch = cache((slug: string, matchNo: number) =>
  publicGet<PublicMatchDetail>(`/events/${slug}/matches/${matchNo}`, { tags: [tags.match(slug, matchNo), tags.players(), tags.settings()], policy: 'matchday' }),
);

/** Current game of a point-scored match. No tags and a 2 s TTL ('live'): the poller of every open page shares one read. */
export const getLiveScore = cache((slug: string, matchNo: number) =>
  publicGet<PublicLiveScore>(`/events/${slug}/matches/${matchNo}/live`, { tags: [], policy: 'live' }),
);

export const getBracket = cache((slug: string, code: string, kind: string) =>
  publicGet<PublicBracket>(`/events/${slug}/draws/${code}?kind=${kind}`, { tags: [tags.draw(slug, code), tags.players()], policy: 'matchday' }),
);

export const getGroups = cache((slug: string, code: string) =>
  publicGet<PublicGroups>(`/events/${slug}/groups/${code}`, { tags: [tags.groups(slug, code), tags.players()], policy: 'matchday' }),
);

export const getEntries = cache((slug: string, code: string, query: string) =>
  publicGet<PublicEntryList>(`/events/${slug}/entries/${code}${query}`, { tags: [tags.event(slug), tags.players(), tags.settings()], policy: 'standard' }),
);

// Exactly the API's PUBLIC_TEAM_PAGE_TAGS: every mutation that changes a team page invalidates one of the two.
export const getTeam = cache((slug: string, teamSlug: string) =>
  publicGet<PublicTeamPage>(`/events/${slug}/teams/${teamSlug}`, { tags: [tags.event(slug), tags.schedule(slug)], policy: 'matchday' }),
);

export const getResultsStrip = cache(() =>
  publicGet<PublicResultsStrip>('/results/strip', { tags: [tags.resultsStrip(), tags.players(), tags.settings()], policy: 'matchday' }),
);

export const getSiteConfig = cache(() => publicGet<PublicSiteConfig>('/site', { tags: [tags.settings()], policy: 'standard' }));

// Routes follow their publication scope (draws, entries, matches and content). The index and every chunk share one cached
// corpus per match-day TTL, so a route can outlive its publication by up to that TTL unless a listed tag refreshes it sooner.
export const getSitemap = cache(() =>
  publicGet<PublicSitemap>('/sitemap', { tags: [tags.events(), tags.articles(), tags.videos(), tags.pages(), tags.rankings(), tags.settings()], policy: 'matchday' }),
);

export const getRankings = cache(() =>
  publicGet<PublicRankingOverview>('/rankings', { tags: [tags.rankings(), tags.players(), tags.events(), tags.settings()], policy: 'standard' }),
);

export const getRankingList = cache((code: string, query = '', searching = false) =>
  publicGet<PublicRankingList>(`/rankings/${code}${query}`, {
    tags: [tags.ranking(code), tags.rankings(), tags.players(), tags.events(), tags.settings()], policy: searching ? 'none' : 'standard',
  }),
);

export const getUnitRankingList = cache((code: string, query = '') =>
  publicGet<PublicUnitRankingList>(`/rankings/${code}/units${query}`, {
    tags: [tags.ranking(code), tags.rankings(), tags.players(), tags.events(), tags.settings()], policy: 'standard',
  }),
);

export const getPlayerList = cache((query = '', searching = false) =>
  publicGet<PublicPlayerList>(`/players${query}`, { tags: [tags.players(), tags.playersList(), tags.rankings(), tags.settings()], policy: searching ? 'none' : 'standard' }),
);

export const getPlayerProfile = cache((slug: string) =>
  publicGet<PublicPlayerProfile | PublicPlayerRedirect>(`/players/${slug}`, {
    tags: [tags.player(slug), tags.players(), tags.rankings(), tags.events(), tags.settings()], policy: 'standard',
  }),
);

export const getPlayerResults = cache((slug: string, query = '') =>
  publicGet<PublicPlayerResults>(`/players/${slug}/results${query}`, {
    tags: [tags.player(slug), tags.players(), tags.events(), tags.settings()], policy: 'matchday',
  }),
);

export const getPlayerUpcoming = cache((slug: string) =>
  publicGet<PublicPlayerUpcoming>(`/players/${slug}/upcoming`, {
    tags: [tags.player(slug), tags.players(), tags.events(), tags.settings()], policy: 'matchday',
  }),
);

export const getEventRankingPoints = cache((slug: string) =>
  publicGet<PublicEventRankingPoints>(`/events/${slug}/ranking-points`, {
    tags: [tags.event(slug), tags.rankings(), tags.settings()], policy: 'standard',
  }),
);

export const getArticles = cache((query: string, searching = false) =>
  publicGet<PublicArticleList>(`/articles${query}`, { tags: [tags.articles(), tags.settings()], policy: searching ? 'none' : 'standard' }),
);

export const getArticle = cache((slug: string) =>
  publicGet<PublicArticle>(`/articles/${slug}`, { tags: [tags.articles(), tags.article(slug)], policy: 'standard' }),
);

export const getVideos = cache((query = '', searching = false) =>
  publicGet<PublicVideoList>(`/videos${query}`, { tags: [tags.videos(), tags.settings()], policy: searching ? 'none' : 'standard' }),
);

export const getVideo = cache((slug: string) =>
  publicGet<PublicVideo>(`/videos/${slug}`, { tags: [tags.videos(), tags.video(slug)], policy: 'standard' }),
);

export const getStaticPage = cache((slug: string) =>
  publicGet<PublicStaticPage>(`/pages/${slug}`, { tags: [tags.pages(), tags.page(slug)], policy: 'standard' }),
);

export const getFooter = cache(() =>
  publicGet<PublicFooter>('/footer', { tags: [tags.pages(), tags.sponsors()], policy: 'standard' }),
);

export const getHomeContent = cache(() =>
  publicGet<PublicHome>('/home', { tags: [tags.home(), tags.articles(), tags.videos(), tags.sponsors(), tags.events(), tags.rankings(), tags.settings()], policy: 'matchday' }),
);

export const getEventContent = cache((slug: string) =>
  publicGet<PublicEventContent>(`/events/${slug}/content`, { tags: [tags.event(slug), tags.articles(), tags.videos(), tags.sponsors(), tags.settings()], policy: 'standard' }),
);
