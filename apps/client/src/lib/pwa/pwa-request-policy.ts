export const PWA_CACHE_PREFIX = 'vttf-';
export const STATIC_CACHE = 'vttf-static';
export const STATIC_CACHE_LIMIT = 200;

export type PwaRequestKind = 'static' | 'navigate' | 'bypass';

/**
 * What the service worker does with one request. Self-contained on purpose (no imports, no closures):
 * the worker script embeds this function with `Function.prototype.toString()`, so the code tested
 * here is the code that runs in the browser.
 *  - static: hashed build assets and brand icons, cache-first
 *  - navigate: page load, network only; the offline page replaces it on a network error
 *  - bypass: not intercepted (API, live scores, RSC, prefetch, POST, other origins)
 */
export function pwaRequestPolicy(href: string, method: string, mode: string, origin: string, rsc: boolean): PwaRequestKind {
  const url = new URL(href);
  if (method !== 'GET' || url.origin !== origin) return 'bypass';
  if (mode === 'navigate') return 'navigate';
  if (rsc || url.searchParams.has('_rsc')) return 'bypass';
  const path = url.pathname;
  if (path.startsWith('/_next/static/') || path.startsWith('/pwa/')) return 'static';
  if (path === '/icon.svg' || path === '/apple-icon.png' || path === '/favicon.ico') return 'static';
  return 'bypass';
}
