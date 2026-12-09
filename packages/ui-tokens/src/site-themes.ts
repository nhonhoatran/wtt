import { tokens, type Tokens } from './tokens.js';

export type SiteThemeName = 'CLASSIC' | 'NATIONAL';
type Overrides = { [K in keyof Tokens]?: Partial<Tokens[K]> };

/** Copy every group so a site variant cannot mutate the admin/CLASSIC token object. */
export function defineSiteTheme(overrides: Overrides): Tokens {
  return Object.fromEntries(Object.entries(tokens).map(([key, value]) => [key, { ...value, ...overrides[key as keyof Tokens] }])) as Tokens;
}

export const SITE_THEMES: Readonly<Record<SiteThemeName, Tokens>> = {
  CLASSIC: tokens,
  NATIONAL: defineSiteTheme({
    color: {
      primary: '#DA251D', primaryStrong: '#9E1A14', primaryText: '#B81D17',
      ink: '#1A1210', data: '#7A1712', dataDeep: '#5E110D', live: '#FFCD00',
      textMuted: '#4A403C', textSubtle: '#6E625D', border: '#E9E1D8', lineStrong: '#9F8F86',
      surfaceAlt: '#FBF7F2', surfaceMuted: '#F4EDE4',
    },
    font: { family: "'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', sans-serif", weights: [400, 500, 600, 700, 800] },
    radius: { button: 6, card: 12 },
    shadow: { card: '0 1px 2px rgb(26 18 16 / 0.06)' },
  }),
};

/** Unknown names include pre-theme cached API payloads. */
export function siteTokens(name?: string | null): Tokens {
  return name === 'NATIONAL' ? SITE_THEMES.NATIONAL : SITE_THEMES.CLASSIC;
}

type ColorKey = keyof Tokens['color'];
export const REQUIRED_CONTRAST_PAIRS: readonly (readonly [ColorKey, ColorKey, number])[] = [
  ['surface', 'primary', 4.5], ['surface', 'primaryStrong', 4.5],
  ['primaryText', 'surface', 4.5], ['primaryText', 'surfaceAlt', 4.5],
  ['ink', 'surface', 4.5], ['surface', 'data', 4.5], ['surface', 'dataDeep', 4.5],
  ['live', 'data', 4.5], ['live', 'ink', 4.5],
  ['textMuted', 'surfaceAlt', 4.5], ['textSubtle', 'surfaceAlt', 4.5],
  ['textMuted', 'surface', 4.5], ['textSubtle', 'surface', 4.5],
  ['successOnDark', 'data', 4.5], ['dangerOnDark', 'data', 4.5],
  ['success', 'surface', 4.5], ['warningText', 'warningSurface', 4.5],
];
