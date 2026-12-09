// How a ranking list turns results into points (phase 09b). PLACEMENT = stage reached (default), ELO = per match rating.
export const RANKING_METHODS = ['PLACEMENT', 'ELO'] as const;
export type RankingMethod = (typeof RANKING_METHODS)[number];

export const RANKING_METHOD_LABELS: Record<RankingMethod, string> = {
  PLACEMENT: 'Theo thành tích (vòng đạt)',
  ELO: 'Điểm ELO (theo từng trận)',
};

export const ELO_K_DEFAULT = 32;
export const ELO_K_MIN = 1;
export const ELO_K_MAX = 100;
export const ELO_INITIAL_DEFAULT = 1500;
export const ELO_INITIAL_MIN = 100;
export const ELO_INITIAL_MAX = 3000;

export function isRankingMethod(value: unknown): value is RankingMethod {
  return typeof value === 'string' && (RANKING_METHODS as readonly string[]).includes(value);
}
