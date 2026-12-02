import { THIRD_PLACE_ROUND_CODE } from '@kamito/shared';
import type { RoundStyle } from './types.js';

const NAMED_ROUNDS: Record<number, string> = { 2: 'F', 4: 'SF', 8: 'QF' };

/** `participants` = number of slots playing in that round (2 = final). */
export function knockoutRoundCode(participants: number): string {
  return NAMED_ROUNDS[participants] ?? `R${participants}`;
}

/** Counted back from the section final so sections of different size share codes: QF-1 is always the decider. */
export function qualifyingRoundCode(roundsFromFinal: number): string {
  return `QF-${roundsFromFinal}`;
}

export function groupRoundCode(roundNumber: number): string {
  return `GR${roundNumber}`;
}

export type RoundCodeInfo =
  | { kind: 'F'; n: number }
  | { kind: 'SF'; n: number }
  | { kind: 'QF'; n: number }
  | { kind: 'R'; n: number } // n = slots playing in the round (F 2, SF 4, QF 8, R16 16...)
  | { kind: 'QUAL'; fromFinal: number } // QF-1 is the qualifying decider
  | { kind: 'GR'; n: number } // group matchday
  | { kind: 'THIRD_PLACE' }; // match between the semifinal losers

const NAMED_KINDS: Record<string, RoundCodeInfo> = {
  [THIRD_PLACE_ROUND_CODE]: { kind: 'THIRD_PLACE' },
  F: { kind: 'F', n: 2 },
  SF: { kind: 'SF', n: 4 },
  QF: { kind: 'QF', n: 8 },
};
const POSITIVE_INT = '[1-9]\\d{0,8}';
const KNOCKOUT_PATTERN = new RegExp(`^R(${POSITIVE_INT})$`);
const QUALIFYING_PATTERN = new RegExp(`^QF-(${POSITIVE_INT})$`);
const GROUP_PATTERN = new RegExp(`^GR(${POSITIVE_INT})$`);

/** Exact inverse of the three generators above plus the fixed third-place code; anything else returns null. */
export function describeRoundCode(code: string): RoundCodeInfo | null {
  const named = Object.hasOwn(NAMED_KINDS, code) ? NAMED_KINDS[code] : undefined;
  if (named) return { ...named } as RoundCodeInfo;
  const knockout = KNOCKOUT_PATTERN.exec(code);
  if (knockout) {
    const n = Number(knockout[1]);
    return n >= 16 && (n & (n - 1)) === 0 ? { kind: 'R', n } : null;
  }
  const qualifying = QUALIFYING_PATTERN.exec(code);
  if (qualifying) return { kind: 'QUAL', fromFinal: Number(qualifying[1]) };
  const group = GROUP_PATTERN.exec(code);
  if (group) return { kind: 'GR', n: Number(group[1]) };
  return null;
}

export function roundCode(style: RoundStyle, participants: number, roundsFromFinal: number): string {
  return style === 'QUALIFYING' ? qualifyingRoundCode(roundsFromFinal) : knockoutRoundCode(participants);
}
