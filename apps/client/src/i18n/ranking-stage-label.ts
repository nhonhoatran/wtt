import { describeRoundCode } from '@kamito/competition-engine';
import { format, type Dictionary } from './get-dictionary';
import { roundLabel } from './render-bracket-labels';

/**
 * Known engine stage codes are translated; custom configured stage codes remain readable.
 * Round codes go through the engine parser, the one place that defines them: QF-k counts back from the
 * qualifying decider (QF-1), so a ranking row carries `fromFinal` as its round number.
 */
export function rankingStageLabel(t: Dictionary, code: string): string {
  if (code === 'W') return t.rankings.stages.winner;
  if (code === 'GROUP') return t.rankings.stages.group;
  const groupPlace = /^GROUP-(\d+)$/.exec(code);
  if (groupPlace) return format(t.rankings.stages.groupPlace, { n: groupPlace[1]! });
  const info = describeRoundCode(code);
  return roundLabel(t.bracket, code, info?.kind === 'QUAL' ? info.fromFinal : 1);
}
