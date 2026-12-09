import type { PublicRankingListInfo } from '@kamito/shared';
import type { Dictionary } from './get-dictionary';

/**
 * Labels of a ranking: ELO periods read "Điểm ELO / Số trận", placement periods keep "Điểm / Số giải".
 * `scoreInline` is for running text (placement lowercases its label; ELO has its own key).
 * `placementScore` lets a caller keep its own placement wording (the player hero says "Điểm xếp hạng").
 */
export function rankingScoreLabels(
  r: Dictionary['rankings'],
  method: PublicRankingListInfo['method'] | undefined,
  placementScore: string = r.points,
): { score: string; scoreInline: string; count: string } {
  if (method === 'ELO') return { score: r.elo.score, scoreInline: r.elo.scoreInline, count: r.elo.matches };
  return { score: placementScore, scoreInline: placementScore.toLowerCase(), count: r.tournaments };
}
