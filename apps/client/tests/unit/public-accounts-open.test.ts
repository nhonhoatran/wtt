import { afterEach, describe, expect, it, vi } from 'vitest';

const getSiteConfig = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/public-data', () => ({ getSiteConfig }));

import { arePublicAccountsOpen } from '../../src/lib/public-accounts-open';

describe('arePublicAccountsOpen', () => {
  afterEach(() => getSiteConfig.mockReset());

  it('follows the site config', async () => {
    getSiteConfig.mockResolvedValue({ publicAccountsEnabled: false });
    expect(await arePublicAccountsOpen()).toBe(false);
    getSiteConfig.mockResolvedValue({ publicAccountsEnabled: true });
    expect(await arePublicAccountsOpen()).toBe(true);
  });

  it('falls back to the registry default (open) when the API cannot answer or omits the field', async () => {
    getSiteConfig.mockRejectedValue(new Error('down'));
    expect(await arePublicAccountsOpen()).toBe(true);
    getSiteConfig.mockResolvedValue({});
    expect(await arePublicAccountsOpen()).toBe(true);
  });
});
