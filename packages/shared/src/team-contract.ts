import { z } from 'zod';
import type { PlayerGender } from './entry-eligibility.js';
import type { UnitBrief } from './unit-contract.js';
import type { AbcSide, TeamTieFormatCode } from './team-tie-formats.js';
import type { RubberState } from './team-tie-score.js';

/** Match/rubber result types, as the Prisma ResultType enum. */
export type ResultType = 'NORMAL' | 'WALKOVER' | 'RETIRED' | 'DISQUALIFIED' | 'BYE';

/** Admin contract for team events (W7): team entries, rosters, line-ups and rubbers. */

const TEAM_TEXT_MAX = 120;
/** Sanity bound; a rubber is at most best of 7. */
const MAX_RUBBER_GAMES = 7;
const MAX_POINTS = 999;

const optionalText = z.string().trim().max(TEAM_TEXT_MAX, `Tối đa ${TEAM_TEXT_MAX} ký tự`).nullable().optional();
const playerId = z.string({ message: 'Chọn VĐV' }).min(1, 'Chọn VĐV');
const expectedVersion = z.number({ message: 'Thiếu phiên bản trận' }).int().min(0);
const points = z.number({ message: 'Nhập điểm' }).int('Điểm phải là số nguyên').min(0, 'Điểm không được âm').max(MAX_POINTS);

export const createTeamEntryBody = z.object({
  name: z.string({ message: 'Nhập tên đội' }).trim().min(1, 'Nhập tên đội').max(TEAM_TEXT_MAX, `Tên đội tối đa ${TEAM_TEXT_MAX} ký tự`),
  nameEn: optionalText,
  club: optionalText,
  /** Registering unit of the team (V2); null clears it. */
  unitId: z.string().uuid('Đơn vị không hợp lệ').nullable().optional(),
});
export type CreateTeamEntryBody = z.infer<typeof createTeamEntryBody>;

export const updateTeamBody = createTeamEntryBody.partial();
export type UpdateTeamBody = z.infer<typeof updateTeamBody>;

export const addTeamMemberBody = z.object({
  playerId,
  overrideReason: z.string().trim().min(3, 'Lý do tối thiểu 3 ký tự').max(500, 'Lý do tối đa 500 ký tự').optional(),
});
export type AddTeamMemberBody = z.infer<typeof addTeamMemberBody>;

/** `null` clears the captain. */
export const setTeamCaptainBody = z.object({ playerId: playerId.nullable() });
export type SetTeamCaptainBody = z.infer<typeof setTeamCaptainBody>;

const tieSide = z.union([z.literal(1), z.literal(2)], { message: 'Chọn đội' });

/** One side's line-up: slot (A/B/C, X/Y/Z, D1/D2) -> player id; slots must belong to the preset (checked by the API). */
export const saveLineupBody = z.object({
  side: tieSide,
  slots: z.record(z.string().min(1).max(4), playerId),
  expectedVersion,
});
export type SaveLineupBody = z.infer<typeof saveLineupBody>;

/** Records which match side the teams drew for A-B-C (SubEvent.teamSideByLot). */
export const setTieSidesBody = z.object({
  abcSide: tieSide,
  expectedVersion,
});
export type SetTieSidesBody = z.infer<typeof setTieSidesBody>;

export const saveRubberBody = z.object({
  games: z.array(z.object({ score1: points, score2: points })).max(MAX_RUBBER_GAMES, `Tối đa ${MAX_RUBBER_GAMES} ván`),
  resultType: z.enum(['NORMAL', 'RETIRED', 'WALKOVER'], { message: 'Chọn loại kết quả' }).default('NORMAL'),
  winnerSide: tieSide.nullable().optional(),
  /** false = save progress, true = confirm the rubber. */
  confirm: z.boolean({ message: 'Thiếu thao tác' }),
  expectedVersion,
});
export type SaveRubberBody = z.infer<typeof saveRubberBody>;

export interface TeamMemberView {
  playerId: string;
  fullName: string;
  code: string;
  birthYear: number | null;
  gender: PlayerGender;
  club: string | null;
  isCaptain: boolean;
  /** Played in at least one started rubber; such a member cannot be removed. */
  hasPlayed: boolean;
}

export interface TeamView {
  id: string;
  slug: string;
  name: string;
  nameEn: string | null;
  club: string | null;
  unit: UnitBrief | null;
  captainPlayerId: string | null;
  members: TeamMemberView[];
}

export interface RubberView {
  number: number;
  kind: 'SINGLES' | 'DOUBLES';
  side1Slots: string[];
  side2Slots: string[];
  side1Players: { id: string; name: string }[];
  side2Players: { id: string; name: string }[];
  state: RubberState;
  resultType: ResultType | null;
  winnerSide: 1 | 2 | null;
  games1: number | null;
  games2: number | null;
  games: { score1: number; score2: number }[];
}

export interface TieView {
  format: TeamTieFormatCode;
  majority: number;
  score1: number;
  score2: number;
  nextRubber: number | null;
  lineup: { side1: Record<string, string>; side2: Record<string, string> };
  lockedSlots: { side1: string[]; side2: string[] };
  rosters: { side1: TeamMemberView[]; side2: TeamMemberView[] };
  rubbers: RubberView[];
  /** Match side that plays A-B-C (1 until a lot is recorded). */
  abcSide: AbcSide;
  /** SubEvent.teamSideByLot: the A-B-C side is drawn per tie. */
  sideByLot: boolean;
  /** A line-up row exists, so the A-B-C side can no longer change. */
  sidesLocked: boolean;
  /** sideByLot and no lot recorded yet: line-ups cannot be entered. */
  sidesPending: boolean;
}

export const TEAM_ERROR_CODES = [
  'USE_TEAM_ENTRY',
  'NOT_A_TEAM_ENTRY',
  'TEAM_FORMAT_REQUIRED',
  'TEAM_FORMAT_NOT_ALLOWED',
  'TEAM_RANKING_NOT_SUPPORTED',
  'TEAM_QUALIFYING_NOT_SUPPORTED',
  'TEAM_BEST_PLACED_NOT_SUPPORTED',
  'TEAM_REGISTRATION_UNSUPPORTED',
  'TEAM_IMPORT_UNSUPPORTED',
  'TEAM_FULL',
  'TEAM_MEMBER_TAKEN',
  'TEAM_MEMBER_HAS_PLAYED',
  'TEAM_MEMBER_NOT_ELIGIBLE',
  /** 404: removing a player who is not (or no longer) on the roster; the client reloads the roster. */
  'TEAM_MEMBER_NOT_FOUND',
  'LINEUP_INVALID',
  'LINEUP_SLOT_LOCKED',
  'LINEUP_MISSING',
  'RUBBER_OUT_OF_ORDER',
  'TIE_DECIDED',
  'TIE_USE_RUBBERS',
  'TIE_SIDES_NOT_ENABLED',
  'TIE_SIDES_REQUIRED',
  'TIE_SIDES_LOCKED',
  'TEAM_ROSTER_MAX_INVALID',
  'TEAM_ROSTER_MAX_TOO_LOW',
] as const;
export type TeamErrorCode = (typeof TEAM_ERROR_CODES)[number];

export const TEAM_AUDIT_ACTIONS = [
  'team.update',
  'team.member.add',
  'team.member.remove',
  'team.captain.set',
  'match.lineup.save',
  'match.tieSides.set',
  'match.rubber.save',
  'match.rubber.confirm',
] as const;
export type TeamAuditAction = (typeof TEAM_AUDIT_ACTIONS)[number];
