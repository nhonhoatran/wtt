import { PUBLIC_AUTH_PAGES } from '@kamito/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import robots from '../../src/app/robots';

beforeEach(() => vi.stubEnv('PUBLIC_SITE_URL', 'https://example.test/'));
afterEach(() => vi.unstubAllEnvs());

it('disallows the 12 locale account paths and keeps the existing rules', () => {
  const result = robots();
  const rules = result.rules as { allow: string; disallow: string[] };
  expect(rules.allow).toBe('/');
  expect(rules.disallow).toEqual(expect.arrayContaining(['/api', '/api/']));
  const accountPaths = rules.disallow.filter((path) => !path.startsWith('/api'));
  expect(accountPaths).toHaveLength(12);
  for (const locale of ['vi', 'en']) for (const page of PUBLIC_AUTH_PAGES) expect(accountPaths).toContain(`/${locale}/${page}`);
  expect(result.sitemap).toBe('https://example.test/sitemap.xml');
});
