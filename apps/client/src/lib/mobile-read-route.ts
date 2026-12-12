import {
  getArticles,
  getArticle,
  getBracket,
  getEvent,
  getEventList,
  getGroups,
  getHomeContent,
  getLiveScore,
  getMatch,
  getMatches,
  getPlayerList,
  getPlayerProfile,
  getPlayerResults,
  getRankingList,
  getRankings,
  getSchedule,
  getSiteConfig,
  isUrlPart,
} from './public-data';

type Rule = (value: string) => boolean;
const page: Rule = (value) => /^[1-9]\d{0,3}$/.test(value);
const search: Rule = (value) => value.length <= 100;
const code: Rule = isUrlPart;
const choices =
  (...values: string[]): Rule =>
  (value) =>
    values.includes(value);
const date: Rule = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(new Date(value).getTime()) &&
  new Date(value).toISOString().slice(0, 10) === value;

function queryString(params: URLSearchParams, rules: Record<string, Rule>): string | null {
  const result = new URLSearchParams();
  const seen = new Set<string>();
  for (const [key, value] of params) {
    if (!Object.hasOwn(rules, key) || !rules[key]!(value) || seen.has(key)) return null;
    seen.add(key);
    if (value.trim()) result.set(key, value.trim());
  }
  const text = result.toString();
  return text ? `?${text}` : '';
}

export interface MobileRead {
  live: boolean;
  searching: boolean;
  load: () => Promise<unknown | null>;
}

/** Explicit public readers only: no user-supplied upstream URLs or authenticated routes. */
export function mobileReadRoute(parts: string[], params: URLSearchParams): MobileRead | null {
  if (!parts.length || parts.length > 5 || !parts.every(isUrlPart) || params.toString().length > 2048)
    return null;
  const path = parts.join('/');
  const searching = Boolean(params.get('q')?.trim());
  const read = (load: MobileRead['load'], live = false): MobileRead => ({ load, live, searching });
  const query = (rules: Record<string, Rule>, load: (query: string) => Promise<unknown | null>) => {
    const value = queryString(params, rules);
    return value === null ? null : read(() => load(value));
  };
  const exact = (load: MobileRead['load'], live = false) => (params.size ? null : read(load, live));

  if (path === 'site')
    return exact(async () => {
      const site = await getSiteConfig();
      return site
        ? { siteName: site.siteName, logo: site.display.logo, tagline: site.display.tagline }
        : null;
    });
  if (path === 'home') return exact(getHomeContent);
  if (path === 'events')
    return query({ page, q: search, status: choices('upcoming', 'ongoing', 'completed') }, (q) =>
      getEventList(q, searching),
    );
  if (path === 'rankings') return exact(getRankings);
  if (path === 'players') return query({ page, q: search }, (q) => getPlayerList(q, searching));
  if (path === 'articles') return query({ page, q: search }, (q) => getArticles(q, searching));
  if (parts[0] === 'articles' && parts.length === 2) return exact(() => getArticle(parts[1]!));
  if (parts[0] === 'rankings' && parts.length === 2)
    return query({ page, q: search }, (q) => getRankingList(parts[1]!, q, searching));
  if (parts[0] === 'players') {
    if (parts.length === 2)
      return exact(async () => {
        let slug = parts[1]!;
        const seen = new Set<string>();
        for (let n = 0; n < 4; n++) {
          if (!isUrlPart(slug) || seen.has(slug)) return null;
          seen.add(slug);
          const profile = await getPlayerProfile(slug);
          if (!profile || !('redirectTo' in profile)) return profile;
          slug = profile.redirectTo;
        }
        return null;
      });
    if (parts.length === 3 && parts[2] === 'results')
      return query({ page }, (q) => getPlayerResults(parts[1]!, q));
  }
  if (parts[0] !== 'events') return null;
  const slug = parts[1]!;
  if (parts.length === 2) return exact(() => getEvent(slug));
  if (parts.length === 3 && parts[2] === 'schedule')
    return query({ session: code, table: code }, (q) => getSchedule(slug, q));
  if (parts.length === 3 && parts[2] === 'matches')
    return query({ page, q: search, state: choices('live', 'completed', 'upcoming'), date, sub: code }, (q) =>
      getMatches(slug, q, searching),
    );
  if (parts.length === 4 && parts[2] === 'groups') return exact(() => getGroups(slug, parts[3]!));
  if (parts.length === 4 && parts[2] === 'draws') {
    const kind = params.get('kind') ?? 'main';
    if (queryString(params, { kind: choices('main', 'qualifying') }) === null) return null;
    return read(() => getBracket(slug, parts[3]!, kind));
  }
  if (parts[2] === 'matches' && /^[1-9]\d{0,8}$/.test(parts[3] ?? '')) {
    if (parts.length === 4) return exact(() => getMatch(slug, Number(parts[3])));
    if (parts.length === 5 && parts[4] === 'live')
      return exact(() => getLiveScore(slug, Number(parts[3])), true);
  }
  return null;
}
