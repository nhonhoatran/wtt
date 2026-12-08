import { describe, expect, it } from 'vitest';
import { activeWorkerSource, retireWorkerSource, workerVersion } from '../../src/lib/pwa/service-worker-script';
import { offlinePageHtml } from '../../src/lib/pwa/offline-page-html';
import { pwaRequestPolicy } from '../../src/lib/pwa/pwa-request-policy';

describe('active worker', () => {
  const source = activeWorkerSource();

  it('is valid script (parses without running)', () => {
    expect(() => new Function(source)).not.toThrow();
  });

  it('embeds the tested policy and the lifecycle steps', () => {
    expect(source).toContain(pwaRequestPolicy.toString());
    for (const part of ['skipWaiting', 'clients.claim', 'navigationPreload', '"vttf-"', '"vttf-static"', "addEventListener('fetch'"]) expect(source).toContain(part);
  });

  it('runs the embedded policy with the same results as the module', () => {
    const declaration = source.slice(source.indexOf('const policy'), source.indexOf("\n\nself.addEventListener('install'"));
    const embedded = new Function(`${declaration}\nreturn policy;`)() as typeof pwaRequestPolicy;
    for (const [href, mode] of [['https://s.test/_next/static/a.js', 'no-cors'], ['https://s.test/vi', 'navigate'], ['https://s.test/api/live/x/1', 'cors']] as const) {
      expect(embedded(href, 'GET', mode, 'https://s.test', false)).toBe(pwaRequestPolicy(href, 'GET', mode, 'https://s.test', false));
    }
  });

  it('never writes pages: only the static cache is put into', () => {
    expect(source.match(/\.put\(/g)).toHaveLength(1);
    expect(source).toContain("response.ok && response.type === 'basic'");
  });

  it('changes its offline cache name when the offline page changes', () => {
    expect(workerVersion('<p>a</p>')).not.toBe(workerVersion('<p>b</p>'));
    expect(workerVersion()).toBe(workerVersion(offlinePageHtml()));
    expect(activeWorkerSource('<p>a</p>')).not.toBe(activeWorkerSource('<p>b</p>'));
  });
});

describe('retire worker', () => {
  const source = retireWorkerSource();

  it('is valid script with no fetch handler, deleting vttf- caches and unregistering', () => {
    expect(() => new Function(source)).not.toThrow();
    expect(source).not.toContain("'fetch'");
    expect(source).toContain('unregister()');
    expect(source).toContain('"vttf-"');
    expect(source).toContain('caches.delete');
  });
});
