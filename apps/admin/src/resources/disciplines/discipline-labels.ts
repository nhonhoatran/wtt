/** Discipline kind and gender labels; kept JSX-free so ranking-labels and the unit tests can load them. */
export type CompetitorKind = 'SINGLES' | 'DOUBLES' | 'TEAM';
export type GenderRule = 'MEN' | 'WOMEN' | 'MIXED' | 'OPEN';

export const COMPETITOR_KIND_LABELS: Record<CompetitorKind, string> = { SINGLES: 'Đơn', DOUBLES: 'Đôi', TEAM: 'Đồng đội' };
export const GENDER_RULE_LABELS: Record<GenderRule, string> = {
  MEN: 'Nam',
  WOMEN: 'Nữ',
  MIXED: 'Nam nữ phối hợp',
  OPEN: 'Không phân biệt',
};

export const toOptions = <K extends string>(labels: Record<K, string>) => (Object.keys(labels) as K[]).map((value) => ({ value, label: labels[value] }));
export const COMPETITOR_KIND_OPTIONS = toOptions(COMPETITOR_KIND_LABELS);
export const GENDER_RULE_OPTIONS = toOptions(GENDER_RULE_LABELS);
