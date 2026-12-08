import { describe, expect, it } from 'vitest';
import { BRAND_WORDMARK, brandIconSvg, brandWordmarkSvg } from './brand-mark.js';
import { tokens } from './tokens.js';

const polygonCount = (svg: string) => (svg.match(/<polygon /g) ?? []).length;

describe('brandIconSvg', () => {
  it.each(['monogram', 'compact', 'maskable'] as const)('%s is a font-free svg using the theme colours', (variant) => {
    const svg = brandIconSvg(variant);
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('viewBox="0 0 64 64"');
    expect(svg).not.toContain('<text');
    expect(svg).toContain(tokens.color.primary);
    expect(svg).toContain(tokens.color.surface);
  });

  it('draws four letters as a monogram and one V when compact', () => {
    expect(polygonCount(brandIconSvg())).toBe(4);
    expect(polygonCount(brandIconSvg('compact'))).toBe(1);
  });

  it('keeps every point inside the viewBox', () => {
    for (const variant of ['monogram', 'compact'] as const) {
      const numbers = [...brandIconSvg(variant).matchAll(/points="([^"]+)"/g)].flatMap((m) => m[1]!.split(/[ ,]/).map(Number));
      expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...numbers)).toBeLessThanOrEqual(64);
    }
  });
});

describe('brandIconSvg maskable', () => {
  const svg = brandIconSvg('maskable');
  const points = [...svg.matchAll(/points="([^"]+)"/g)].flatMap((m) => m[1]!.split(' ').map((pair) => pair.split(',').map(Number) as [number, number]));

  it('is a full-bleed square without rounded corners', () => {
    expect(svg).not.toContain('rx=');
    expect(polygonCount(svg)).toBe(4);
  });

  it('keeps every letter point inside the 10%-90% box and the circular safe zone', () => {
    for (const [x, y] of points) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(6.4);
      expect(Math.max(x, y)).toBeLessThanOrEqual(57.6);
      expect(Math.hypot(x - 32, y - 32)).toBeLessThanOrEqual(25.6);
    }
  });

  it('rounded variants keep their rx', () => {
    expect(brandIconSvg('monogram')).toContain('rx=');
  });
});

describe('brandWordmarkSvg', () => {
  it('spells VTTF with four polygons and no text node', () => {
    const svg = brandWordmarkSvg();
    expect(polygonCount(svg)).toBe(4);
    expect(svg).not.toContain('<text');
    expect(svg).toContain(`viewBox="0 0 ${BRAND_WORDMARK.width} ${BRAND_WORDMARK.height}"`);
    expect(svg).toContain(`fill="${tokens.color.surface}"`);
    expect(brandWordmarkSvg('#000')).toContain('fill="#000"');
  });
});
