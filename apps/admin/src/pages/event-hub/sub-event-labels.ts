import { formatVnd, TEAM_TIE_FORMAT_CODES, TEAM_TIE_FORMATS, type TeamTieFormatCode } from '@kamito/shared';
import type { CompetitorKind } from '../../resources/disciplines/discipline-labels.ts';

export type SubEventFormat = 'KNOCKOUT' | 'GROUP_KNOCKOUT';

export interface SubEventRecord {
  id: string;
  code: string;
  name: string | null;
  format: SubEventFormat;
  hasQualifying: boolean;
  /** Plays a match between the semifinal losers; locked once a main draw exists. */
  hasThirdPlaceMatch: boolean;
  maxEntries: number | null;
  /** Whole VND per player (singles) or per pair (doubles); 0 = free. */
  entryFeeVnd: number;
  matchFormatId: string;
  groupScoringRuleId: string | null;
  rankingListId: string | null;
  /** Tie preset of a TEAM sub-event; null for singles and doubles. */
  teamFormat?: TeamTieFormatCode | null;
  /** TEAM only: the A-B-C side is drawn per tie; locked once the sub-event has a draw. */
  teamSideByLot?: boolean;
  /** TEAM only: roster maximum per team; null = the preset's maximum. */
  teamRosterMax?: number | null;
  discipline: { id: string; code: string; name: string; competitorKind: CompetitorKind; genderRule: 'MEN' | 'WOMEN' | 'MIXED' | 'OPEN' };
  category: { id: string; code: string; name: string } | null;
  matchFormat: { id: string; name: string; bestOf: number; pointsPerGame: number; winBy: number };
  groupScoringRule: { id: string; name: string } | null;
  rankingList: { id: string; code: string; name: string } | null;
}

export const SUB_EVENT_FORMAT_LABELS: Record<SubEventFormat, string> = {
  KNOCKOUT: 'Loại trực tiếp',
  GROUP_KNOCKOUT: 'Vòng bảng + loại trực tiếp',
};
export const SUB_EVENT_FORMAT_OPTIONS = (Object.keys(SUB_EVENT_FORMAT_LABELS) as SubEventFormat[]).map((value) => ({
  value,
  label: SUB_EVENT_FORMAT_LABELS[value],
}));
/** Pre-selected when the form opens; the user can change it. */
export const DEFAULT_SUB_EVENT_FORMAT: SubEventFormat = 'KNOCKOUT';

/** Team tie presets as the sub-event form offers them; each label names the rubbers and their order. */
export const TEAM_FORMAT_OPTIONS = TEAM_TIE_FORMAT_CODES.map((code) => ({ value: code, label: TEAM_TIE_FORMATS[code].label }));

/** Lines under "Thể thức" in the list, in the order the edit form asks for them. */
export const subEventFormatNotes = (row: Pick<SubEventRecord, 'hasQualifying'> & Partial<Pick<SubEventRecord, 'hasThirdPlaceMatch' | 'teamFormat'>>): string[] => [
  ...(row.teamFormat ? [TEAM_TIE_FORMATS[row.teamFormat].short] : []),
  ...(row.hasQualifying ? ['Có vòng loại'] : []),
  ...(row.hasThirdPlaceMatch ? ['Có tranh hạng Ba'] : []),
];

export const subEventTitle = (row: Pick<SubEventRecord, 'name' | 'discipline' | 'category'>) =>
  row.name ?? (row.category ? `${row.discipline.name} – ${row.category.name}` : row.discipline.name);

export const subEventsKey = (eventId: string) => ['admin-sub-events', eventId];

export const matchFormatSummary = (format: Pick<SubEventRecord['matchFormat'], 'bestOf' | 'pointsPerGame' | 'winBy'>) =>
  `${format.bestOf} ván, ván ${format.pointsPerGame} điểm, cách biệt ${format.winBy}`;

/** Unit next to an entry count: players for singles, pairs for doubles, teams for team events. */
export const ENTRY_UNIT_LABELS: Record<CompetitorKind, string> = { SINGLES: 'VĐV', DOUBLES: 'cặp', TEAM: 'đội' };
/** Toolbar button that opens the add panel; matches the panel title "Thêm {unit} vào {code}". */
export const ADD_ENTRY_LABELS: Record<CompetitorKind, string> = { SINGLES: 'Thêm VĐV', DOUBLES: 'Thêm cặp', TEAM: 'Thêm đội' };
/** Title of the entry name column (entries table, standings). */
export const ENTRY_NAME_TITLES: Record<CompetitorKind, string> = { SINGLES: 'VĐV', DOUBLES: 'Cặp', TEAM: 'Đội' };

/** Hint under the fee field; the team unit is named only where it applies. */
export const feeExtraText = (team: boolean) =>
  `Mỗi VĐV với nội dung đơn, mỗi cặp với nội dung đôi${team ? ', mỗi đội với nội dung đồng đội' : ''}. Để 0 nếu miễn phí.`;

export const SUB_EVENT_RULES_LOCKED_TEXT = 'Nội dung đã có bốc thăm nên không đổi được thể thức. Muốn đổi thể thức trận cho một vòng loại trực tiếp, chọn ở tab Bốc thăm.';
const SUB_EVENT_DRAFT_HINT = ' Bấm “Xóa bản nháp” ở tab Bốc thăm rồi đổi thể thức.';

/** Notice text; a sub-event with only draft draws also learns how to unlock it. */
export const subEventRulesLockedText = (draws?: { status: string }[]) =>
  draws?.some((draw) => draw.status === 'PUBLISHED') ? SUB_EVENT_RULES_LOCKED_TEXT : SUB_EVENT_RULES_LOCKED_TEXT + SUB_EVENT_DRAFT_HINT;

/** Digits of the fee input grouped the way the rest of the product writes money, without the unit (the input's suffix shows it). */
export const feeInputFormatter = (value: string | number | undefined): string => {
  if (value === undefined || value === null || value === '') return '';
  const amount = Number(value);
  return Number.isSafeInteger(amount) && amount >= 0 ? formatVnd(amount, 'vi').replace(/\s*đ$/u, '') : '';
};
/**
 * Digits only; no digits (or a minus sign) is an empty field, so the user can clear it and type again. A pasted decimal part is
 * dropped: ",50" in vi grouping, ".50" only when an English grouping comma ("150,000.00") shows the text is en. Without that
 * comma "." is never a decimal (Backspace on "1.500" leaves "1.50", which must read as 150).
 */
export const feeInputParser = (text: string | undefined): number => {
  const raw = (text ?? '').trim();
  const whole = /,\d{3}/.test(raw) ? raw.replace(/\.\d{1,2}(?=\D*$)/, '') : raw.replace(/,\d{1,2}(?=\D*$)/, '');
  const digits = raw.startsWith('-') ? '' : whole.replace(/\D/g, '');
  // InputNumber reads null as "empty"; the payloads turn it into 0.
  return digits === '' ? (null as unknown as number) : Number(digits);
};
