import { toOptions } from '../../resources/disciplines/discipline-labels.ts';
import type { CompetitorKind as RankingKind } from './ranking-rules-state.ts';

export { GENDER_RULE_LABELS, GENDER_RULE_OPTIONS } from '../../resources/disciplines/discipline-labels.ts';
/** Ranking lists and rules exist for singles and doubles only; team sub-events take no ranking points. */
export type { RankingKind };
export const RANKING_KIND_LABELS: Record<RankingKind, string> = { SINGLES: 'Đơn', DOUBLES: 'Đôi' };
export const RANKING_KIND_OPTIONS = toOptions(RANKING_KIND_LABELS);

export type PointsSource = 'AUTO' | 'MANUAL';
export type SnapshotStatus = 'DRAFT' | 'PUBLISHED';

export const POINTS_SOURCE_LABELS: Record<PointsSource, string> = { AUTO: 'Tự động', MANUAL: 'Thủ công' };
export const POINTS_SOURCE_COLORS: Record<PointsSource, string | undefined> = { AUTO: undefined, MANUAL: 'blue' };
export const POINTS_SOURCE_OPTIONS = (Object.keys(POINTS_SOURCE_LABELS) as PointsSource[]).map((value) => ({
  value,
  label: POINTS_SOURCE_LABELS[value],
}));

export const SNAPSHOT_STATUS_LABELS: Record<SnapshotStatus, string> = { DRAFT: 'Bản nháp', PUBLISHED: 'Đã công bố' };
export const SNAPSHOT_STATUS_COLORS: Record<SnapshotStatus, string | undefined> = { DRAFT: undefined, PUBLISHED: 'green' };
export const SNAPSHOT_STATUS_OPTIONS = (Object.keys(SNAPSHOT_STATUS_LABELS) as SnapshotStatus[]).map((value) => ({
  value,
  label: SNAPSHOT_STATUS_LABELS[value],
}));

export const POINTS_VALIDITY_OPTIONS = [
  { value: 'true', label: 'Còn hạn' },
  { value: 'false', label: 'Hết hạn' },
];

