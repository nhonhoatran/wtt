import { contrastRatio, tokens, type Tokens } from '@kamito/ui-tokens';

export { contrastRatio };

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

export function isHexColor(value: string): boolean {
  return HEX_COLOR.test(value);
}

/** White or ink, whichever reads better on the given background. Malformed input falls back to ink. */
export function readableTextColor(background: string, palette: Tokens = tokens): string {
  if (!isHexColor(background)) return palette.color.ink;
  const onWhite = contrastRatio(background, palette.color.surface);
  const onInk = contrastRatio(background, palette.color.ink);
  return onWhite > onInk ? palette.color.surface : palette.color.ink;
}
