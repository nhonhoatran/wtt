import type { PublicEventCard } from '@kamito/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TierBadge } from '../../src/components/events/tier-badge';
import { getSiteTheme } from '../../src/lib/site-theme';

vi.mock('../../src/lib/site-theme', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../src/lib/site-theme')>(),
  getSiteTheme: vi.fn(),
}));

const tier = (colorHex: string): PublicEventCard['tier'] => ({ code: 'TEST', name: 'Giải quốc gia', nameEn: 'National', colorHex });
const render = async (colorHex: string, filled = true) => renderToStaticMarkup(await TierBadge({ tier: tier(colorHex), locale: 'vi', filled }));

describe('tier badge theme markup', () => {
  beforeEach(() => vi.mocked(getSiteTheme).mockReset());

  it('retains the original CLASSIC inline style without theme variables', async () => {
    vi.mocked(getSiteTheme).mockResolvedValue('CLASSIC');
    const html = await render('#FFFFFF');
    expect(html).toContain('style="background:#FFFFFF;color:#0A0A0A"');
    expect(html).not.toContain('--tier-');
    expect(html).not.toContain('var(');
  });

  it('uses NATIONAL ink for a light tier and white for a dark tier', async () => {
    vi.mocked(getSiteTheme).mockResolvedValue('NATIONAL');
    expect(await render('#FFFFFF')).toContain('style="background:#FFFFFF;color:#1A1210"');
    expect(await render('#7A1712')).toContain('style="background:#7A1712;color:#FFFFFF"');
  });

  it('does not load theme data for dots or invalid colours', async () => {
    expect(await render('#FFFFFF', false)).toContain('style="background:#FFFFFF"');
    expect(await render('invalid')).not.toContain('style=');
    expect(getSiteTheme).not.toHaveBeenCalled();
  });
});
