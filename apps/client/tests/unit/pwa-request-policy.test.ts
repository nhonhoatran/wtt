import { describe, expect, it } from 'vitest';
import { pwaRequestPolicy, type PwaRequestKind } from '../../src/lib/pwa/pwa-request-policy';

const ORIGIN = 'https://site.test';

describe('pwaRequestPolicy', () => {
  const table: [string, string, string, string, boolean, PwaRequestKind][] = [
    ['hashed build chunk', `${ORIGIN}/_next/static/chunks/a.js`, 'GET', 'no-cors', false, 'static'],
    ['PWA icon', `${ORIGIN}/pwa/icon-192.png`, 'GET', 'no-cors', false, 'static'],
    ['brand icons', `${ORIGIN}/icon.svg`, 'GET', 'no-cors', false, 'static'],
    ['page navigation', `${ORIGIN}/vi`, 'GET', 'navigate', false, 'navigate'],
    ['account navigation', `${ORIGIN}/vi/account`, 'GET', 'navigate', false, 'navigate'],
    ['live score API', `${ORIGIN}/api/live/x/1`, 'GET', 'cors', false, 'bypass'],
    ['health API', `${ORIGIN}/api/health`, 'GET', 'cors', false, 'bypass'],
    ['RSC query', `${ORIGIN}/vi?_rsc=1`, 'GET', 'cors', false, 'bypass'],
    ['RSC header', `${ORIGIN}/vi/news`, 'GET', 'cors', true, 'bypass'],
    ['form POST navigation', `${ORIGIN}/vi/contact`, 'POST', 'navigate', false, 'bypass'],
    ['cross-origin static path', 'https://cdn.test/_next/static/a.js', 'GET', 'no-cors', false, 'bypass'],
    ['cross-origin navigation', 'https://other.test/vi', 'GET', 'navigate', false, 'bypass'],
    ['page fetched as data, not navigation', `${ORIGIN}/vi/events/x`, 'GET', 'cors', false, 'bypass'],
    ['static path with POST', `${ORIGIN}/_next/static/a.js`, 'POST', 'cors', false, 'bypass'],
    ['offline page itself', `${ORIGIN}/offline.html`, 'GET', 'cors', false, 'bypass'],
  ];
  it.each(table)('%s', (_name, href, method, mode, rsc, expected) => {
    expect(pwaRequestPolicy(href, method, mode, ORIGIN, rsc)).toBe(expected);
  });
});
