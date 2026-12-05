import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SiteLogo } from '../../src/components/layout/site-logo';

const logo = { url: 'https://cdn.test/site-logo/u-320.webp', width: 320, height: 80, alt: null, altEn: null };
const render = (props: Partial<Parameters<typeof SiteLogo>[0]>) => renderToStaticMarkup(SiteLogo({ siteName: 'VTTF', logo: null, logoStyle: 'WORDMARK', ...props }));

describe('SiteLogo', () => {
  it('shows the uploaded logo with the site name as alt, whatever the style', () => {
    for (const logoStyle of ['WORDMARK', 'TEXT'] as const) {
      const html = render({ logo, logoStyle });
      expect(html).toContain('<img');
      expect(html).toContain('src="https://cdn.test/site-logo/u-320.webp"');
      expect(html).toContain('alt="VTTF"');
      expect(html).not.toContain('<svg');
    }
  });

  it('draws the VTTF wordmark as a labelled svg without text', () => {
    const html = render({});
    expect(html).toContain('<svg');
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="VTTF"');
    expect(html.match(/<polygon /g)).toHaveLength(4);
    expect(html).not.toContain('<img');
  });

  it('TEXT restores the site name text and the accent bar', () => {
    const html = render({ logoStyle: 'TEXT', siteName: 'Giải bóng bàn Kamito' });
    expect(html).toContain('Giải bóng bàn Kamito');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('<svg');
    expect(html).not.toContain('<img');
  });
});
