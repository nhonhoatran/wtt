import { describeRoundCode } from '@kamito/competition-engine';
import type { PublicSideSource } from '@kamito/shared';
import { format, type Dictionary } from './get-dictionary';

type BracketDict = Dictionary['bracket'];

/** Labels a code via the engine parser: knockout, qualifying (QF-1 is the decider, others use the round number) or group matchday. */
export function roundLabel(t: BracketDict, code: string, number: number): string {
  const info = describeRoundCode(code);
  if (!info) {
    const custom = /^R(\d+)$/.exec(code);
    return custom ? format(t.rounds.R, { n: custom[1]! }) : code;
  }
  if (info.kind === 'F' || info.kind === 'SF' || info.kind === 'QF') return t.rounds[info.kind];
  if (info.kind === 'R') return format(t.rounds.R, { n: info.n });
  if (info.kind === 'GR') return format(t.rounds.GR, { n: info.n });
  if (info.kind === 'THIRD_PLACE') return t.rounds.THIRD;
  return info.fromFinal === 1 ? t.rounds.QUAL_FINAL : format(t.rounds.QUAL, { n: number });
}

export function sideSourceLabel(t: BracketDict, source: PublicSideSource | null): string {
  if (!source) return t.source.TBD;
  if (source.type === 'WINNER_OF') return format(t.source.WINNER_OF, { matchNo: source.matchNo });
  if (source.type === 'LOSER_OF') return format(t.source.LOSER_OF, { matchNo: source.matchNo });
  if (source.type === 'QUALIFIER') return format(t.source.QUALIFIER, { index: source.index });
  if (source.type === 'BEST_PLACED') {
    return source.place === 2 ? format(t.source.BEST_PLACED_2, { index: source.index }) : format(t.source.BEST_PLACED_N, { place: source.place, index: source.index });
  }
  const key = source.place === 1 ? 'GROUP_PLACE_1' : source.place === 2 ? 'GROUP_PLACE_2' : 'GROUP_PLACE_N';
  return format(t.source[key], { group: source.group, place: source.place });
}
