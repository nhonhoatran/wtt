import { formatVnd } from '@kamito/shared';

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
  discipline: { id: string; code: string; name: string; competitorKind: 'SINGLES' | 'DOUBLES'; genderRule: 'MEN' | 'WOMEN' | 'MIXED' | 'OPEN' };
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

/** Lines under "Thể thức" in the list, in the order the edit form asks for them. */
export const subEventFormatNotes = (row: Pick<SubEventRecord, 'hasQualifying'> & Partial<Pick<SubEventRecord, 'hasThirdPlaceMatch'>>): string[] => [
  ...(row.hasQualifying ? ['Có vòng loại'] : []),
  ...(row.hasThirdPlaceMatch ? ['Có tranh hạng Ba'] : []),
];

export const subEventTitle = (row: Pick<SubEventRecord, 'name' | 'discipline' | 'category'>) =>
  row.name ?? (row.category ? `${row.discipline.name} – ${row.category.name}` : row.discipline.name);

export const subEventsKey = (eventId: string) => ['admin-sub-events', eventId];

export const matchFormatSummary = (format: Pick<SubEventRecord['matchFormat'], 'bestOf' | 'pointsPerGame' | 'winBy'>) =>
  `${format.bestOf} ván, ván ${format.pointsPerGame} điểm, cách biệt ${format.winBy}`;

/** Unit next to an entry count: players for singles, pairs for doubles. */
export const entryUnit = (kind: SubEventRecord['discipline']['competitorKind']) => (kind === 'DOUBLES' ? 'cặp' : 'VĐV');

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
