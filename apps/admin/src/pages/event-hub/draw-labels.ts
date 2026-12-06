import { describeRoundCode } from '@kamito/competition-engine';
import type { DrawKind, DrawOverviewRow, DrawRef, DrawStatus, GroupSeedingMode, SideSource } from './draw-types';

export const DRAW_KIND_LABELS: Record<DrawKind, string> = { GROUP: 'Bảng đấu', QUALIFYING: 'Vòng loại', MAIN: 'Nhánh chính' };

/** Tag presets: draft stays the default grey, published green, structure locked blue. */
export const DRAW_STATUS_LABELS: Record<DrawStatus, string> = { DRAFT: 'Nháp', PUBLISHED: 'Đã công bố' };
export const DRAW_STATUS_COLORS: Record<DrawStatus, string | undefined> = { DRAFT: undefined, PUBLISHED: 'green' };
export const DRAW_LOCKED_LABEL = 'Đã khóa';

// Mirrors MIN_GROUP_SIZE in @kamito/competition-engine (structural, not a business value).
export const MIN_GROUP_SIZE = 3;
// Mirrors MAX_GROUP_SIZE in @kamito/competition-engine.
export const MAX_GROUP_SIZE = 20;

/** From the winner alone up to the first four of a group (the API refuses a number the smallest group cannot give). */
export const ADVANCE_PER_GROUP_OPTIONS = [
  { value: 1, label: 'Nhất bảng (1)' },
  { value: 2, label: 'Nhất và nhì bảng (2)' },
  { value: 3, label: 'Nhất đến hạng 3 (3)' },
  { value: 4, label: 'Nhất đến hạng 4 (4)' },
];

/** GROUP draws: how seeds are placed into groups. */
export const GROUP_SEEDING_OPTIONS: { value: GroupSeedingMode; label: string }[] = [
  { value: 'POT_ORDER', label: 'Theo nhóm hạt giống (mặc định)' },
  { value: 'SNAKE', label: 'Rắn (ITTF): 1→A, 2→B… rồi quay lại' },
];

/** The place right after those who advance is the one the best-placed seats are filled from. */
export const bestPlacedPlaceWords = (place: number) => (place === 2 ? 'nhì bảng' : `hạng ${place}`);
/** Without a known advance number the place part is left out. */
export const bestPlacedFieldLabel = (advancePerGroup: number | null | undefined) =>
  advancePerGroup ? `Số suất ${bestPlacedPlaceWords(advancePerGroup + 1)} tốt nhất` : 'Số suất tốt nhất';
export const bestPlacedTitle = (place: number) => {
  const words = `${bestPlacedPlaceWords(place)} tốt nhất`;
  return words.charAt(0).toUpperCase() + words.slice(1);
};

interface GroupFeed {
  groupCount: number | null;
  advancePerGroup: number | null;
  bestPlacedCount?: number | null;
}

/** Players the main draw gets from the groups: every group sends N, plus the M best-placed seats. */
export const mainEntryCount = ({ groupCount, advancePerGroup, bestPlacedCount }: GroupFeed) => (groupCount ?? 0) * (advancePerGroup ?? 0) + (bestPlacedCount ?? 0);

/** A third-place match needs two real semifinals, so a bracket under 4 players cannot have one. */
export const THIRD_PLACE_MIN_ENTRIES = 4;
export const thirdPlaceTooSmall = (feed: GroupFeed) => feed.groupCount != null && feed.advancePerGroup != null && mainEntryCount(feed) < THIRD_PLACE_MIN_ENTRIES;

export const drawsOverviewKey = (eventId: string) => ['admin-event-draws', eventId];
export const DRAW_VIEW_KEY = 'admin-draw-view';
export const drawViewKey = (drawId: string | undefined) => [DRAW_VIEW_KEY, drawId];

export type OverallDrawState = 'NONE' | 'DRAFT' | 'PUBLISHED';

/** No draw yet, every draw published, or at least one draft left. */
export function overallDrawState(draws: DrawRef[] | undefined): OverallDrawState {
  if (!draws || draws.length === 0) return 'NONE';
  return draws.every((draw) => draw.status === 'PUBLISHED') ? 'PUBLISHED' : 'DRAFT';
}

export const OVERALL_LABELS: Record<OverallDrawState, string> = { NONE: 'Chưa bốc', DRAFT: 'Nháp', PUBLISHED: 'Đã công bố' };
export const OVERALL_COLORS: Record<OverallDrawState, string | undefined> = { NONE: undefined, DRAFT: undefined, PUBLISHED: 'green' };

/** Antd Badge statuses for the status dot (colour is never the only cue: the dot also carries an aria-label). */
export const OVERALL_BADGE_STATUS: Record<OverallDrawState, 'default' | 'warning' | 'success'> = { NONE: 'default', DRAFT: 'warning', PUBLISHED: 'success' };

/** Section heading: in a group + knockout format the main draw is the knockout stage after the groups. */
export function drawSectionTitle(kind: DrawKind, format: 'KNOCKOUT' | 'GROUP_KNOCKOUT'): string {
  if (kind === 'GROUP') return 'Vòng bảng';
  if (kind === 'QUALIFYING') return 'Vòng loại';
  return format === 'GROUP_KNOCKOUT' ? 'Vòng loại trực tiếp' : DRAW_KIND_LABELS.MAIN;
}

export const overviewOf = (rows: DrawOverviewRow[] | undefined, subEventId: string) => rows?.find((row) => row.subEventId === subEventId);

/**
 * Round title from the engine's parsed code. A qualifying code counts back from the section final (QF-1 is the decider),
 * so its ordinal comes from the round's own `number`; without it only the stage is shown. `inSection` drops the
 * "Vòng loại · " prefix where a "Vòng loại" heading already sits above. Custom "R{n}" codes keep their old title;
 * other unknown codes stay as sent.
 */
export function roundTitle(code: string, number?: number, options: { inSection?: boolean } = {}): string {
  const info = describeRoundCode(code);
  if (!info) {
    const custom = /^R(\d+)$/.exec(code);
    return custom ? `Vòng ${custom[1]}` : code;
  }
  if (info.kind === 'F') return 'Chung kết';
  if (info.kind === 'SF') return 'Bán kết';
  if (info.kind === 'QF') return 'Tứ kết';
  if (info.kind === 'R') return `Vòng ${info.n}`;
  if (info.kind === 'GR') return `Lượt ${info.n}`;
  if (info.kind === 'THIRD_PLACE') return 'Tranh hạng Ba';
  const prefix = options.inSection ? '' : 'Vòng loại · ';
  if (info.fromFinal === 1) return `${prefix}Lượt quyết định`;
  return number ? `${prefix}Lượt ${number}` : 'Vòng loại';
}

export function sideSourceLabel(source: SideSource | null): string {
  if (!source) return 'Chờ xác định';
  if (source.type === 'WINNER_OF') return `Thắng #${source.matchNo}`;
  if (source.type === 'LOSER_OF') return `Thua #${source.matchNo}`;
  if (source.type === 'QUALIFIER') return `Suất vòng loại ${source.index}`;
  if (source.type === 'BEST_PLACED') return `${bestPlacedTitle(source.place)} #${source.index}`;
  const place = source.place === 1 ? 'Nhất' : source.place === 2 ? 'Nhì' : `Hạng ${source.place}`;
  return `${place} bảng ${source.group}`;
}
