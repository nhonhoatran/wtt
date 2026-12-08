import { tokens } from './tokens.js';

/** Letters are polygons on a 10 x 10 unit grid, so the marks need no font. */
const LETTERS = {
  V: '0,0 2.6,0 5,6.8 7.4,0 10,0 6.3,10 3.7,10',
  T: '0,0 10,0 10,2.4 6.2,2.4 6.2,10 3.8,10 3.8,2.4 0,2.4',
  F: '0,0 10,0 10,2.4 2.4,2.4 2.4,4.2 8,4.2 8,6.4 2.4,6.4 2.4,10 0,10',
} as const;
type Letter = keyof typeof LETTERS;

const GRID = 10;
const ICON_SIZE = 64;
const LETTER_GAP = 3;

const shift = (points: string, dx: number, dy: number, scale: number) =>
  points
    .split(' ')
    .map((pair) => {
      const [x, y] = pair.split(',').map(Number) as [number, number];
      return `${+(x * scale + dx).toFixed(2)},${+(y * scale + dy).toFixed(2)}`;
    })
    .join(' ');

const polygons = (items: { letter: Letter; x: number; y: number; scale: number }[]) =>
  items.map(({ letter, x, y, scale }) => shift(LETTERS[letter], x, y, scale));

const WORD: Letter[] = ['V', 'T', 'T', 'F'];

/** "VTTF" on one line: viewBox size and one polygon `points` string per letter. */
export const BRAND_WORDMARK = {
  width: WORD.length * GRID + (WORD.length - 1) * LETTER_GAP,
  height: GRID,
  polygons: polygons(WORD.map((letter, i) => ({ letter, x: i * (GRID + LETTER_GAP), y: 0, scale: 1 }))),
} as const;

/** `color` is any SVG paint; the header passes `currentColor` through the inline copy instead. */
export function brandWordmarkSvg(color: string = tokens.color.surface): string {
  const { width, height } = BRAND_WORDMARK;
  const body = BRAND_WORDMARK.polygons.map((points) => `<polygon points="${points}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" fill="${color}">${body}</svg>`;
}

export type BrandIconVariant = 'monogram' | 'compact' | 'maskable';

/**
 * monogram = "VT/TF" 2 x 2 (32 px and up); compact = a single "V" that stays legible at 16 px;
 * maskable = full-bleed square (the OS crops it) with the monogram kept inside the circular safe zone.
 */
export function brandIconSvg(variant: BrandIconVariant = 'monogram'): string {
  const maskable = variant === 'maskable';
  const cell = maskable ? 16 : 20;
  const step = maskable ? 19.5 : cell + 4;
  const pad = maskable ? (ICON_SIZE - (step + cell)) / 2 : 10;
  const letters =
    variant === 'compact'
      ? [{ letter: 'V' as const, x: 10, y: 12, scale: 4.4 }]
      : (['V', 'T', 'T', 'F'] as const).map((letter, i) => ({ letter, x: pad + (i % 2) * step, y: pad + Math.floor(i / 2) * step, scale: cell / GRID }));
  const body = polygons(letters).map((points) => `<polygon points="${points}"/>`).join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ICON_SIZE} ${ICON_SIZE}">` +
    `<rect width="${ICON_SIZE}" height="${ICON_SIZE}"${maskable ? '' : ` rx="${tokens.radius.card * 2}"`} fill="${tokens.color.primary}"/>` +
    `<g fill="${tokens.color.surface}">${body}</g></svg>`
  );
}
