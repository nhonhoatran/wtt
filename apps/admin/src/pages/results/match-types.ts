import type { MatchForecast, MatchUmpireView, TieView } from '@kamito/shared';

export type MatchStatus = 'SCHEDULED' | 'LIVE' | 'OFFICIAL';
export type MatchResultType = 'NORMAL' | 'WALKOVER' | 'RETIRED' | 'DISQUALIFIED';
export type MatchStatusFilter = 'OPEN' | MatchStatus;

export interface EntryBrief {
  id: string;
  displayName: string;
  /** Seed number from the draw; null or missing when the entry is not seeded. */
  seed?: number | null;
  players: { id: string; fullName: string; club: string | null }[];
}

export interface MatchListItem {
  id: string;
  matchNo: number;
  eventId: string;
  subEventId: string;
  subEventCode: string;
  subEventName: string | null;
  /** Older cached responses may not yet carry the optional catalog color. */
  discipline?: { id: string; code: string; name: string; colorHex: string | null };
  drawKind: 'MAIN' | 'QUALIFYING' | 'GROUP';
  roundCode: string;
  /** Older cached responses may not carry it yet; labels then fall back to the stage name. */
  roundNumber?: number;
  groupCode: string | null;
  status: MatchStatus;
  resultType: MatchResultType | null;
  winnerSide: 1 | 2 | null;
  /** Null until the match has an official result (SCHEDULED and LIVE rows). */
  games1: number | null;
  games2: number | null;
  side1: EntryBrief | null;
  side2: EntryBrief | null;
  ready: boolean;
  version: number;
  sessionId?: string | null;
  tableId?: string | null;
  tableCode?: string | null;
  tableName?: string | null;
  orderInSession?: number | null;
  scheduledAt?: string | null;
  /** Set when the match went LIVE; older cached responses may not carry it. */
  startedAt?: string | null;
  /** When the result became official; null before that. Older cached responses may not carry it. */
  officialAt?: string | null;
  /** Real end of play ("Kết thúc trận" or the deciding game); null while playing. Older cached responses may not carry it. */
  finishedAt?: string | null;
  /** Planning duration set for this match only; null = the format's estimate. */
  estimatedMinutesOverride?: number | null;
  /** Expected start (display only); present only while `schedule.liveForecast` is on and the session is today's. */
  forecast?: MatchForecast;
  /** Effective umpire (own choice or the table's); null when none is assigned. */
  umpire: MatchUmpireView | null;
  /** Livestream or replay link set by the desk; null or missing when none. */
  stream?: { url: string; label: string | null } | null;
  /** Whether the signed-in user may enter a result on this match (umpires: only their own). */
  canEnter: boolean;
  /** A team tie: its score is the rubbers won. Older cached responses may not carry it. */
  isTie?: boolean;
}

export interface MatchDetail extends MatchListItem {
  games: { number: number; score1: number; score2: number }[];
  format: { name: string; bestOf: number; pointsPerGame: number; winBy: number };
  /** Display name of the user who confirmed the result (OFFICIAL only); null when unknown. */
  officialBy?: { name: string } | null;
  /** Last score amendment; null when never amended. */
  amendedAt: string | null;
  amendedBy: { name: string } | null;
  /** Line-ups, rosters and rubbers of a team tie; null (missing in older payloads) for other matches. */
  tie?: TieView | null;
}

export interface MatchWriteResponse {
  data: MatchDetail;
  warnings?: string[];
}

export type ReopenEffect = 'CLEAR_SIDE' | 'REVERT_AUTO' | 'RESET_RESULT';

export interface ReopenCell {
  matchId: string;
  matchNo: number;
  side: 1 | 2;
  entryId: string;
  entryName: string;
  status: MatchStatus;
  effect: ReopenEffect;
  /** LOSER: a semifinal loser sitting in the third-place match. */
  via: 'ADVANCE' | 'SEAT' | 'LOSER';
}

export interface ReopenPreview {
  affected: ReopenCell[];
  blocking: ReopenCell[];
}

export const MATCH_STATUS_LABELS: Record<MatchStatus, string> = { SCHEDULED: 'Chưa đấu', LIVE: 'Đang đấu', OFFICIAL: 'Đã chốt' };
export const MATCH_STATUS_COLORS: Record<MatchStatus, string | undefined> = { SCHEDULED: undefined, LIVE: 'processing', OFFICIAL: 'green' };

export const STATUS_FILTER_OPTIONS: { value: MatchStatusFilter; label: string }[] = [
  { value: 'OPEN', label: 'Chưa chốt' },
  { value: 'SCHEDULED', label: 'Chưa đấu' },
  { value: 'LIVE', label: 'Đang đấu' },
  { value: 'OFFICIAL', label: 'Đã chốt' },
];

export const RESULT_TYPE_LABELS: Record<MatchResultType, string> = {
  NORMAL: 'Kết quả thường',
  WALKOVER: 'Không đến',
  RETIRED: 'Bỏ cuộc giữa trận',
  DISQUALIFIED: 'Truất quyền thi đấu',
};

export const PENDING_SIDE_LABEL = 'Chờ xác định';
export const MATCH_CONFLICT_TEXT = 'Trận vừa được cập nhật bởi người khác';
export const PUBLIC_REFRESH_DELAYED = 'PUBLIC_REFRESH_DELAYED';

export const sideName = (side: EntryBrief | null): string => side?.displayName ?? PENDING_SIDE_LABEL;
export const isOpenMatch = (match: Pick<MatchListItem, 'status' | 'ready'>): boolean => match.ready && match.status !== 'OFFICIAL';
export const firstOpenMatch = (rows: readonly MatchListItem[] | undefined): MatchListItem | undefined => rows?.find(isOpenMatch);

export const matchScoreText = (match: Pick<MatchListItem, 'status' | 'resultType' | 'games1' | 'games2'>): string => {
  if (match.games1 === null || match.games2 === null) return '';
  const score = `${match.games1}–${match.games2}`;
  return match.resultType && match.resultType !== 'NORMAL' ? `${score} (${RESULT_TYPE_LABELS[match.resultType]})` : score;
};

export const formatText = (format: MatchDetail['format']): string => `${format.bestOf} ván · ${format.pointsPerGame} điểm · cách ${format.winBy}`;

export const matchesKey = (eventId: string | undefined) => ['admin-matches', eventId];
export const matchDetailKey = (matchId: string | null) => ['admin-match', matchId];
