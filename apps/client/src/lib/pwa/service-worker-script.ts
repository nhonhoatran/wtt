import { createHash } from 'node:crypto';
import { OFFLINE_PAGE_PATH, offlinePageHtml } from './offline-page-html';
import { PWA_CACHE_PREFIX, STATIC_CACHE, STATIC_CACHE_LIMIT, pwaRequestPolicy } from './pwa-request-policy';

const PRECACHED_ICONS = ['/icon.svg', '/pwa/icon-192.png', '/pwa/icon-512.png', '/apple-icon.png'];

/** Cache name suffix: changes whenever the offline page or the request policy changes. */
export function workerVersion(offlineHtml: string = offlinePageHtml()): string {
  return createHash('sha256').update(offlineHtml).update(pwaRequestPolicy.toString()).digest('hex').slice(0, 12);
}

/**
 * The worker that runs while the switch is on. Stores only hashed build assets and brand icons;
 * pages, /api/*, RSC and account data are never written to a cache.
 */
export function activeWorkerSource(offlineHtml: string = offlinePageHtml()): string {
  return `'use strict';
const PREFIX = ${JSON.stringify(PWA_CACHE_PREFIX)};
const STATIC = ${JSON.stringify(STATIC_CACHE)};
const LIMIT = ${STATIC_CACHE_LIMIT};
const OFFLINE_CACHE = ${JSON.stringify(`${PWA_CACHE_PREFIX}offline-${workerVersion(offlineHtml)}`)};
const OFFLINE_URL = ${JSON.stringify(OFFLINE_PAGE_PATH)};
const ICONS = ${JSON.stringify(PRECACHED_ICONS)};
const policy = (${pwaRequestPolicy.toString()});

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    // Offline page and its icons live in the versioned cache: rebuilt per version, never trimmed.
    const offline = await caches.open(OFFLINE_CACHE);
    await offline.add(new Request(OFFLINE_URL, { cache: 'reload' }));
    try { await offline.addAll(ICONS.map((path) => new Request(path, { cache: 'reload' }))); } catch (_) { /* icons then come from the network */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => {});
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== STATIC && key !== OFFLINE_CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function trim(cache) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - LIMIT)).map((key) => cache.delete(key)));
}

async function staticResponse(request) {
  try {
    if (!new URL(request.url).pathname.startsWith('/_next/static/')) {
      // Unhashed icons: answered from this version's cache, so a new version brings new icons.
      const icon = await (await caches.open(OFFLINE_CACHE)).match(request);
      return icon || (await fetch(request));
    }
    const cache = await caches.open(STATIC);
    const hit = await cache.match(request);
    if (hit) return hit;
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') {
      await cache.put(request, response.clone());
      await trim(cache);
    }
    return response;
  } catch (_) {
    return fetch(request);
  }
}

async function navigateResponse(event) {
  try {
    return (await event.preloadResponse) || (await fetch(event.request));
  } catch (_) {
    // Only a network error lands here; 4xx/5xx/429 responses are returned as they are.
    const offline = await (await caches.open(OFFLINE_CACHE)).match(OFFLINE_URL);
    return offline || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  let kind = 'bypass';
  try { kind = policy(request.url, request.method, request.mode, self.location.origin, request.headers.has('RSC')); } catch (_) { return; }
  if (kind === 'static') event.respondWith(staticResponse(request));
  else if (kind === 'navigate') event.respondWith(navigateResponse(event));
});
`;
}

/** Served while the switch is off: removes itself and every vttf-* cache. No fetch handler, and open tabs are not reloaded. */
export function retireWorkerSource(): string {
  return `'use strict';
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(${JSON.stringify(PWA_CACHE_PREFIX)})).map((key) => caches.delete(key)));
    await self.registration.unregister();
  })());
});
`;
}
