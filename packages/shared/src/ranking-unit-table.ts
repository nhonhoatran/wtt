/** Per-list unit ranking table (06a): how player points add up to a unit. */

export const UNIT_AGGREGATIONS = ['ALL', 'TOP_N'] as const;
export type UnitAggregationMode = (typeof UNIT_AGGREGATIONS)[number];

export const UNIT_AGGREGATION_LABELS: Record<UnitAggregationMode, string> = {
  ALL: 'Cộng điểm mọi VĐV',
  TOP_N: 'Cộng điểm N VĐV cao nhất',
};

export const UNIT_TOP_N_MIN = 1;
export const UNIT_TOP_N_MAX = 50;
