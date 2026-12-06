import { ConflictException, ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import type { AbcSide, TeamTieFormat } from '@kamito/shared';
import { fieldError } from '../../common/validation/parse-body.js';
import type { MatchDetailRow } from '../matches/match-result-view.js';
import { tieFormatOf as presetOf } from '../public-competition/public-live-games.js';
import { clearUnstartedTieRows } from '../teams/team-tie-rows-cleanup.js';

type Tx = Prisma.TransactionClient;

/** Team tie errors (codes from the W7 contract, TEAM_ERROR_CODES). */
export const tieUseRubbers = (message = 'Trận đồng đội nhập kết quả theo từng trận con') => new ConflictException({ code: 'TIE_USE_RUBBERS', message });
export const tieDecided = () => new ConflictException({ code: 'TIE_DECIDED', message: 'Trận đồng đội đã phân thắng thua. Mở lại trận để sửa' });
export const notATeamTie = () => new UnprocessableEntityException({ code: 'NOT_A_TEAM_ENTRY', message: 'Trận này không phải trận đồng đội' });
export const lineupInvalid = (field: string, message: string) => fieldError(field, message, 'LINEUP_INVALID');
export const lineupSlotLocked = (slot: string) =>
  new ConflictException({ code: 'LINEUP_SLOT_LOCKED', message: `Vị trí ${slot} đã thi đấu, không đổi VĐV được`, fields: { [`slots.${slot}`]: 'Đã thi đấu' } });
export const tieSidesNotEnabled = () => new ConflictException({ code: 'TIE_SIDES_NOT_ENABLED', message: 'Nội dung không bật bốc thăm bên A-B-C.' });
export const tieSidesRequired = () =>
  new ConflictException({ code: 'TIE_SIDES_REQUIRED', message: 'Nhập kết quả bốc thăm bên A-B-C trước khi xếp thứ tự thi đấu.' });
export const tieSidesLocked = () =>
  new ConflictException({ code: 'TIE_SIDES_LOCKED', message: 'Đã nhập thứ tự thi đấu. Xóa thứ tự của cả hai đội trước khi đổi bên A-B-C.' });
export const lineupMissing = (number: number) => new ConflictException({ code: 'LINEUP_MISSING', message: `Chưa đủ đội hình cho trận con ${number}` });
export const rubberOutOfOrder = (number: number) => new ConflictException({ code: 'RUBBER_OUT_OF_ORDER', message: `Chốt trận con ${number} trước` });
export const rubberNotFound = () => new NotFoundException({ code: 'RUBBER_NOT_FOUND', message: 'Không có trận con này' });
export const rubberForbidden = (message: string) => new ForbiddenException({ code: 'FORBIDDEN', message });

/** The preset of a tie, or null for a singles or doubles match. */
export const tieFormatOf = (m: { subEvent: { teamFormat: string | null } }): TeamTieFormat | null => presetOf(m.subEvent.teamFormat);

/** Match side that plays A-B-C: the recorded lot, else side 1. */
export const abcSideOf = (m: { teamAbcSide: number | null }): AbcSide => (m.teamAbcSide === 2 ? 2 : 1);

/** start, un-start, save-progress and amend go through the rubbers on a tie. */
export function assertNotTie(m: MatchDetailRow): void {
  if (tieFormatOf(m)) throw tieUseRubbers();
}

/**
 * A tie is confirmed at match level only as a whole-team walkover or disqualification, before any rubber starts,
 * and without games: a tie's score is its rubbers, and it never has Game rows.
 */
export async function assertTieConfirmAllowed(tx: Tx, m: MatchDetailRow, resultType: string, games: readonly unknown[]): Promise<void> {
  if (!tieFormatOf(m)) return;
  if (resultType !== 'WALKOVER' && resultType !== 'DISQUALIFIED') throw tieUseRubbers();
  if (games.length > 0) throw fieldError('games', 'Xử thắng cả đội không nhập ván đấu');
  if ((await tx.teamRubber.count({ where: { matchId: m.id, status: { not: 'SCHEDULED' } } })) > 0) {
    throw tieUseRubbers('Đã có trận con bắt đầu, nhập kết quả theo từng trận con');
  }
}

const RUBBER_AUDIT = { number: true, status: true, resultType: true, winnerSide: true, games1: true, games2: true, games: true } as const;
const LINEUP_AUDIT = { side: true, slot: true, playerId: true } as const;

/** What a reset deleted from one tie, kept in its `match.resetByReopen` audit row. */
export interface ClearedTieRows {
  rubbers: Prisma.TeamRubberGetPayload<{ select: typeof RUBBER_AUDIT }>[];
  lineups: Prisma.TeamTieLineupGetPayload<{ select: typeof LINEUP_AUDIT }>[];
  /** The A-B-C lot that was cleared with the line-ups (SubEvent.teamSideByLot); absent when none was recorded. */
  abcSide?: number;
}

/**
 * Before a reopen clears sides or resets results of later ties: a reset tie loses its line-ups and rubbers (its
 * opponent changes); a tie that only loses a side drops that side's unstarted line-up (31b cleanup). A tie left
 * without any line-up row also loses its A-B-C lot: the lot was drawn between the old pairing. Returns what was
 * deleted from each reset tie by match id, for the audit.
 */
export async function clearReopenedTieRows(tx: Tx, cells: readonly { matchId: string; entryId: string; effect: string }[]): Promise<Map<string, ClearedTieRows>> {
  const cleared = new Map<string, ClearedTieRows>();
  const touched = new Set<string>();
  for (const cell of cells) {
    touched.add(cell.matchId);
    if (cell.effect !== 'RESET_RESULT') {
      await clearUnstartedTieRows(tx, cell.entryId, { matchIds: [cell.matchId] });
      continue;
    }
    // Both sides of a reset tie come as cells: read and delete once.
    if (cleared.has(cell.matchId)) continue;
    const where = { matchId: cell.matchId };
    const rubbers = await tx.teamRubber.findMany({ where, orderBy: { number: 'asc' }, select: RUBBER_AUDIT });
    const lineups = await tx.teamTieLineup.findMany({ where, orderBy: [{ side: 'asc' }, { slot: 'asc' }], select: LINEUP_AUDIT });
    if (rubbers.length + lineups.length === 0) continue;
    await tx.teamTieLineup.deleteMany({ where });
    await tx.teamRubber.deleteMany({ where });
    cleared.set(cell.matchId, { rubbers, lineups });
  }
  for (const matchId of touched) {
    const row = await tx.match.findUnique({ where: { id: matchId }, select: { teamAbcSide: true, _count: { select: { teamLineups: true } } } });
    if (!row || row.teamAbcSide === null || row._count.teamLineups > 0) continue;
    await tx.match.update({ where: { id: matchId }, data: { teamAbcSide: null } });
    cleared.set(matchId, { rubbers: [], lineups: [], ...cleared.get(matchId), abcSide: row.teamAbcSide });
  }
  return cleared;
}
