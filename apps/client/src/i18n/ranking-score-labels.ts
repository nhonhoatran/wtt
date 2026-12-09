import type { PublicRankingListInfo } from '@kamito/shared';
import type { Dictionary } from './get-dictionary';

/** Column labels of a ranking: ELO periods read "Điểm ELO / Số trận", placement periods keep "Điểm / Số giải". */
export function rankingScoreLabels(r: Dictionary['rankings'], method: PublicRankingListInfo['method'] | undefined): { score: string; count: string } {
  return method === 'ELO' ? { score: r.elo.score, count: r.elo.matches } : { score: r.points, count: r.tournaments };
}
