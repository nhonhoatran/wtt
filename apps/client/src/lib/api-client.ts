import { API_GLOBAL_PREFIX, PUBLIC_API_SEGMENT, SSR_SECRET_HEADER } from '@kamito/shared';
import { revalidateSeconds, type CachePolicy } from './cache-policy';
import { serverEnv } from './server-env';
import { sharedPublicCache } from './public-response-cache';
import { warnPublicRedis } from './public-redis';
import { microCache, singleFlight } from './public-single-flight';

/** How long one process reuses an answer while Redis is missing or failing. */
const NO_REDIS_MICRO_CACHE_MS = 2000;

export interface PublicGetOptions {
  tags: string[];
  policy: CachePolicy;
}

/**
 * Server-only read of the public API. `data: null` (content missing or not public) comes back as null so
 * the page calls notFound(); that answer is a cached 200, so a taken-down page also expires on its TTL.
 */
export async function publicGet<T>(path: string, { tags, policy }: PublicGetOptions): Promise<T | null> {
  const base = serverEnv.apiInternalUrl().replace(/\/+$/, '');
  const fetchUpstream = async (): Promise<T | null> => {
    const response = await fetch(`${base}/${API_GLOBAL_PREFIX}/${PUBLIC_API_SEGMENT}${path}`, {
      headers: { [SSR_SECRET_HEADER]: serverEnv.ssrSecret(), 'Accept-Encoding': 'gzip' },
      cache: 'no-store',
      signal: AbortSignal.timeout(serverEnv.apiTimeoutMs()),
    });
    if (!response.ok) throw new Error(`public API ${path} answered ${response.status}`);
    return ((await response.json()) as { data: T | null }).data;
  };
  // Policy none (search, sitemap) is never cached or shared between callers.
  const ttlMs = policy === 'none' ? 0 : revalidateSeconds(policy) * 1000;
  if (!ttlMs) return fetchUpstream();
  const cache = sharedPublicCache();
  const key = `${base}:${path}:${policy}:${[...tags].sort().join(',')}`;
  let generation: string | undefined;
  if (cache) {
    try {
      const cached = await cache.read(key);
      generation = cached.generation;
      if (cached.payload !== undefined) return JSON.parse(cached.payload) as T | null;
    } catch { warnPublicRedis(); }
  }
  // One upstream call per key per process while a miss is in flight; the write is skipped when the generation moved.
  // The flight key carries the cache generation: a request made after a revalidation must not join a flight that started before it.
  const load = () => singleFlight(`${key}#${generation ?? 'none'}`, async () => {
    const data = await fetchUpstream();
    if (cache && generation !== undefined) {
      try { await cache.write(key, JSON.stringify(data), tags, ttlMs, generation); }
      catch { warnPublicRedis(); }
    }
    return data;
  });
  // Without a working shared cache every repeat would reach the API, so a very short per-process copy bridges the gap.
  return generation === undefined ? microCache(key, NO_REDIS_MICRO_CACHE_MS, load) : load();
}
