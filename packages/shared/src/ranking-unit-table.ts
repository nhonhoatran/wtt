/** Per-list unit ranking table (06a): how player points add up to a unit. */

export const UNIT_AGGREGATIONS = ['ALL', 'TOP_N'] as const;
export type UnitAggregationMode = (typeof UNIT_AGGREGATIONS)[number];

export const UNIT_AGGREGATION_LABELS: Record<UnitAggregationMode, string> = {
  ALL: 'Cộng điểm mọi VĐV',
  TOP_N: 'Cộng điểm N VĐV cao nhất',
};

export const UNIT_TOP_N_MIN = 1;
export const UNIT_TOP_N_MAX = 50;

/** Same-unit doubles pair: both players count, or the pair counts once (the higher of the two players' points). */
export const UNIT_PAIR_COUNTINGS = ['PER_PLAYER', 'ONCE_PER_UNIT'] as const;
export type UnitPairCountingMode = (typeof UNIT_PAIR_COUNTINGS)[number];

export const UNIT_PAIR_COUNTING_LABELS: Record<UnitPairCountingMode, string> = {
  PER_PLAYER: 'Tính điểm từng VĐV',
  ONCE_PER_UNIT: 'Đôi cùng đơn vị chỉ tính một lần',
};

/** Suggested N when the admin picks "Top N" (form pre-fill only; not stored as a default). */
export const UNIT_TOP_N_SUGGESTED = 5;

/** Unit rule as frozen on a snapshot (or read from the list when the snapshot predates the columns). */
export interface UnitRuleOptions {
  aggregation: UnitAggregationMode;
  topN: number | null;
  kind: 'PROVINCE' | 'SECTOR' | 'CLUB' | null;
  pairCounting: UnitPairCountingMode;
  kindFallback: boolean;
  includeHidden: boolean;
}

/** Vietnamese sentences for the options that differ from the defaults; empty when all are default. */
export function describeUnitRuleOptions(rule: Pick<UnitRuleOptions, 'pairCounting' | 'kind' | 'kindFallback' | 'includeHidden'>): string[] {
  const parts: string[] = [];
  if (rule.pairCounting === 'ONCE_PER_UNIT') parts.push('Đôi cùng đơn vị chỉ tính một lần (lấy điểm cao hơn của hai VĐV).');
  if (rule.kind !== null && rule.kindFallback) parts.push('Điểm của đơn vị khác loại được tính cho đơn vị cùng loại VĐV thuộc tại thời điểm đạt điểm.');
  if (!rule.includeHidden) parts.push('Đơn vị đang ẩn không được xếp hạng.');
  return parts;
}
