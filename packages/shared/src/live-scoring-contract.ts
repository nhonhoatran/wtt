import { z } from 'zod';
import type { PublicGame } from './public-bracket-contract.js';

/** `Event.liveScoringMode`: GAME = the umpire enters finished games (today); POINT = the umpire taps every point. */
export const LIVE_SCORING_MODES = ['GAME', 'POINT'] as const;
export type LiveScoringMode = (typeof LIVE_SCORING_MODES)[number];

export const LIVE_POINT_BATCH_MAX = 50;
export const LIVE_POINT_MAX_GAME_NO = 15;
export const LIVE_POINT_MAX_SCORE = 99;
/** How many of the newest phone clientKeys the live state lists (`recentKeys`). */
export const LIVE_RECENT_KEYS_MAX = 200;

export const LIVE_POINT_ERROR_CODES = ['LIVE_SCORING_OFF', 'LIVE_SCORING_UNSUPPORTED', 'POINT_SEQ_CONFLICT', 'MATCH_ALREADY_DECIDED', 'NOTHING_TO_UNDO'] as const;
export type LivePointErrorCode = (typeof LIVE_POINT_ERROR_CODES)[number];

const score = z.number().int('Điểm phải là số nguyên').min(0).max(LIVE_POINT_MAX_SCORE);

/** One tap. `expectedSeq` is the last seq the device saw before it; `clientKey` makes a retry idempotent. */
export const livePointItem = z
  .object({
    clientKey: z.string().uuid('clientKey phải là uuid'),
    expectedSeq: z.number().int().min(0),
    gameNo: z.number().int().min(1).max(LIVE_POINT_MAX_GAME_NO),
    action: z.enum(['POINT', 'UNDO', 'SET']),
    side: z.union([z.literal(1), z.literal(2)]).optional(),
    score1: score.optional(),
    score2: score.optional(),
  })
  .superRefine((item, ctx) => {
    if (item.action === 'POINT' && item.side === undefined) ctx.addIssue({ code: 'custom', path: ['side'], message: 'Chọn bên ghi điểm' });
    if (item.action === 'SET' && (item.score1 === undefined || item.score2 === undefined)) ctx.addIssue({ code: 'custom', path: ['score1'], message: 'Nhập tỷ số cả hai bên' });
  });
export type LivePointItem = z.infer<typeof livePointItem>;

export const livePointsBody = z.object({
  items: z
    .array(livePointItem)
    .min(1, 'Cần ít nhất một thao tác')
    .max(LIVE_POINT_BATCH_MAX, `Tối đa ${LIVE_POINT_BATCH_MAX} thao tác mỗi lần`)
    .refine((items) => new Set(items.map((i) => i.clientKey)).size === items.length, 'clientKey bị trùng trong cùng một lần gửi'),
});
export type LivePointsBody = z.infer<typeof livePointsBody>;

export interface LiveCurrentGame {
  gameNo: number;
  score1: number;
  score2: number;
}

export interface AdminLiveState {
  mode: LiveScoringMode;
  status: string;
  version: number;
  format: { bestOf: number; pointsPerGame: number; winBy: number };
  /** Finished games already saved (the `Game` rows). */
  games: PublicGame[];
  /** The game in play; null when the match is decided or not open for points. */
  current: LiveCurrentGame | null;
  lastSeq: number;
  decided: boolean;
  /** clientKeys of the last LIVE_RECENT_KEYS_MAX phone rows (POINT/UNDO/SET) in seq order; desk rows are left out. */
  recentKeys: string[];
  /** The caller may send points now (POINT mode, SCHEDULED or LIVE, not decided). */
  canEnter: boolean;
  /** `Match.finishedAt`: set by "Kết thúc trận" or the deciding game. Optional for older APIs. */
  finishedAt?: string | null;
  /** Setting `liveScoring.refuseTapsAfterFinish` is on (default): while `finishedAt` is set on an undecided match, POINT/SET get 409 MATCH_FINISHED. */
  lockedAfterFinish?: boolean;
}

export interface PublicLiveScore {
  matchNo: number;
  status: string;
  mode: LiveScoringMode;
  games1: number | null;
  games2: number | null;
  games: PublicGame[];
  current: LiveCurrentGame | null;
  seq: number;
  updatedAt: string;
}
