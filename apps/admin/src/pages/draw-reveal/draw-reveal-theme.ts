import type { CSSProperties } from 'react';

export type RevealTheme = 'light' | 'dark';

/** The page's colour custom properties (`--r-*`); the light set comes from the antd tokens, the dark set is fixed below. */
export interface RevealPalette {
  page: string;
  card: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
  accentBg: string;
  /** Start colour of the "just landed" flash behind a new name; the name text stays AA on it. */
  flash: string;
  empty: string;
}

/**
 * Dark stage: every text colour is at least 4.5:1 (WCAG AA) on both the page and the card background, and on the
 * accent tint behind a just-drawn name (see draw-reveal-theme.test.mjs). `empty` is a decorative placeholder dash.
 */
export const DARK_PALETTE: RevealPalette = {
  page: '#0b1220',
  card: '#131f36',
  text: '#f1f5f9',
  muted: '#b4c0d3',
  border: '#34445f',
  accent: '#8ec1ff',
  accentBg: '#1d3b66',
  flash: '#2a63b0',
  empty: '#7a8aa5',
};

/** Theme from the `?theme=` value; anything else is ignored so a typo in the URL cannot blank the screen. */
export function parseTheme(raw: string | null): RevealTheme | null {
  return raw === 'light' || raw === 'dark' ? raw : null;
}

/** URL wins (it is what the presenter last chose on this screen), then the saved setting, then light. */
export function resolveTheme(fromUrl: string | null, fromSetting: string | undefined): RevealTheme {
  return parseTheme(fromUrl) ?? parseTheme(fromSetting ?? null) ?? 'light';
}

export function paletteVars(palette: RevealPalette): CSSProperties {
  return {
    '--r-page': palette.page,
    '--r-card': palette.card,
    '--r-text': palette.text,
    '--r-muted': palette.muted,
    '--r-border': palette.border,
    '--r-accent': palette.accent,
    '--r-accent-bg': palette.accentBg,
    '--r-flash': palette.flash,
    '--r-empty': palette.empty,
  } as CSSProperties;
}

function channel(value: number): number {
  const v = value / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** WCAG 2.x contrast ratio of two `#rrggbb` colours. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}
