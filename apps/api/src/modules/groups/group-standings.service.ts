import { Injectable, NotFoundException } from '@nestjs/common';
import { calculateGroupStandings, type GroupMatchInput, type GroupScoringRuleInput, type GroupStandingsResult, type TieInput } from '@kamito/competition-engine';
import { AuditService } from '../../common/audit/audit.service.js';
import { lockGroups, type Draw, type Group, type Prisma } from '@kamito/db';
import { tiebreakersSchema } from '@kamito/shared';
import { conflict } from '../draws/draw-errors.js';
import { loadDrawLocked } from '../draws/draw-lock.js';
import { pickMatchFormat } from '../draws/round-format-view.js';
import { rubberGames } from '../matches/tie-view.js';
import { tieFormatOf } from '../public-competition/public-live-games.js';
import { syncBestPlaced } from './best-placed-sync.js';

type Tx = Prisma.TransactionClient;

const OFFICIAL_RUBBERS = { where: { status: 'OFFICIAL' }, orderBy: { number: 'asc' }, select: { number: true, resultType: true, winnerSide: true, games: true } } as const;
type RubberRow = { number: number; resultType: string | null; winnerSide: number | null; games: Prisma.JsonValue };

/**
 * Scoring input of a tie: its official rubbers numbered 1..n. The API never writes a DISQUALIFIED rubber
 * (saveRubberBody allows NORMAL/RETIRED/WALKOVER), but the column is the shared ResultType enum, so a row could
 * still hold one; it counts as a retirement (games kept, 32a contract) rather than being dropped from the table.
 */
function tieInput(rubberCount: number, rubbers: RubberRow[]): TieInput {
  return {
    rubberCount,
    rubbers: rubbers.flatMap((r) => {
      const winnerSide = r.winnerSide === 1 || r.winnerSide === 2 ? r.winnerSide : null;
      const resultType = r.resultType === 'DISQUALIFIED' ? 'RETIRED' : r.resultType;
      if (r.number < 1 || r.number > rubberCount || !winnerSide || (resultType !== 'NORMAL' && resultType !== 'WALKOVER' && resultType !== 'RETIRED')) return [];
      return [{ resultType, winnerSide, games: rubberGames(r.games) }];
    }),
  };
}

/** Ordered lot-decided rows as `entryId:rank`; two states with the same signature hold the same lot outcome. */
const lotSignature = (rows: readonly { entryId: string; rank: number | null; byLot: boolean }[]) =>
  rows.filter((r) => r.byLot).map((r) => `${r.entryId}:${r.rank}`).sort().join('|');

export const groupNotFound = () => new NotFoundException({ code: 'GROUP_NOT_FOUND', message: 'Không tìm thấy bảng đấu' });

@Injectable()
export class GroupStandingsService {
  constructor(private readonly audit: AuditService) {}

  /**
   * Opens every group write in the fixed lock order SubEvent, Draw, Group. Phase 07 result confirmation
   * calls this before touching a group match, then `recompute` in the same transaction.
   */
  async lockForWrite(tx: Tx, groupId: string): Promise<{ draw: Draw; group: Group }> {
    const probe = await tx.group.findUnique({ where: { id: groupId }, select: { drawId: true } });
    if (!probe) throw groupNotFound();
    const draw = await loadDrawLocked(tx, probe.drawId);
    await lockGroups(tx, probe.drawId);
    const group = await tx.group.findUnique({ where: { id: groupId } });
    if (!group) throw groupNotFound();
    return { draw, group };
  }

  /**
   * Pure read: standings from the group's current matches. Manual ranks default to the stored ones and
   * only survive while the tie they settle is unchanged (the calculator drops the rest).
   */
  async compute(tx: Tx, groupId: string, manualRanks?: Readonly<Record<string, number>>): Promise<GroupStandingsResult> {
    const group = await tx.group.findUnique({
      where: { id: groupId },
      include: {
        members: { select: { entryId: true, entry: { select: { status: true } } }, orderBy: { slot: 'asc' } },
        standings: { select: { entryId: true, manualRank: true } },
        draw: { select: { randomSeed: true, advancePerGroup: true, matchFormat: true, subEvent: { select: { matchFormat: true, groupScoringRule: true, teamFormat: true } } } },
        matches: { include: { games: { orderBy: { number: 'asc' } }, round: { select: { matchFormat: true } }, teamRubbers: OFFICIAL_RUBBERS } },
      },
    });
    if (!group) throw groupNotFound();
    const { draw } = group;
    if (draw.advancePerGroup === null) throw new Error(`Group draw of group ${groupId} has no advancePerGroup`);
    const rule = draw.subEvent.groupScoringRule ?? (await tx.groupScoringRule.findFirst({ where: { isDefault: true, isActive: true } }));
    if (!rule) throw conflict('GROUP_RULE_MISSING', 'Nội dung chưa có luật tính điểm bảng');

    const preset = tieFormatOf(draw.subEvent.teamFormat);
    const stored = Object.fromEntries(group.standings.filter((s) => s.manualRank !== null).map((s) => [s.entryId, s.manualRank as number]));
    const matches: GroupMatchInput[] = group.matches.map((m) => ({
      side1EntryId: m.side1EntryId as string,
      side2EntryId: m.side2EntryId as string,
      status: m.status,
      resultType: m.resultType,
      winnerSide: m.winnerSide === 1 || m.winnerSide === 2 ? m.winnerSide : null,
      isVoided: m.isVoided,
      format: pickMatchFormat(m.round, draw, draw.subEvent),
      games: m.games.map((g) => ({ score1: g.score1, score2: g.score2 })),
      ...(preset && { tie: tieInput(preset.rubbers.length, m.teamRubbers) }),
    }));
    const ruleInput: GroupScoringRuleInput = { ...rule, tiebreakers: tiebreakersSchema.parse(rule.tiebreakers) };
    return calculateGroupStandings({
      entryIds: group.members.map((m) => m.entryId),
      matches,
      rule: ruleInput,
      // Only a placeholder: every match above carries its own resolved format.
      format: draw.subEvent.matchFormat,
      advancePerGroup: draw.advancePerGroup,
      // Same secrecy model as the best-placed lots: the draw seed is never shown, so the order cannot be predicted.
      lotKey: `${draw.randomSeed}:lot:${group.code}`,
      withdrawnEntryIds: group.members.filter((m) => m.entry.status === 'WITHDRAWN').map((m) => m.entryId),
      manualRanks: manualRanks ?? stored,
    });
  }

  /** Caller holds the locks from `lockForWrite`. Replaces every standing row of the group and bumps Group.version. */
  async recompute(tx: Tx, groupId: string, manualRanks?: Readonly<Record<string, number>>): Promise<{ result: GroupStandingsResult; version: number }> {
    const result = await this.compute(tx, groupId, manualRanks);
    const previous = await tx.groupStanding.findMany({ where: { groupId }, select: { entryId: true, rank: true, byLot: true } });
    await tx.groupStanding.deleteMany({ where: { groupId } });
    await tx.groupStanding.createMany({
      data: result.rows.map((row) => ({
        groupId,
        entryId: row.entryId,
        played: row.played,
        won: row.won,
        lost: row.lost,
        matchPoints: row.matchPoints,
        gamesFor: row.gamesFor,
        gamesAgainst: row.gamesAgainst,
        pointsFor: row.pointsFor,
        pointsAgainst: row.pointsAgainst,
        rubbersFor: row.rubbersFor,
        rubbersAgainst: row.rubbersAgainst,
        rank: row.rank,
        qualified: row.qualified,
        needsManualTiebreak: row.needsManualTiebreak,
        manualRank: row.manualRank,
        byLot: row.byLot,
      })),
    });
    await this.auditLots(tx, groupId, previous, result);
    const group = await tx.group.update({ where: { id: groupId }, data: { version: { increment: 1 } } });
    await syncBestPlaced(tx, group.drawId);
    return { result, version: group.version };
  }

  /** Records `group.autoLot` once per change of the lot outcome, so repeated recomputes stay silent. */
  private async auditLots(tx: Tx, groupId: string, previous: { entryId: string; rank: number | null; byLot: boolean }[], result: GroupStandingsResult): Promise<void> {
    if (lotSignature(previous) === lotSignature(result.rows)) return;
    const group = await tx.group.findUniqueOrThrow({ where: { id: groupId }, select: { code: true, drawId: true } });
    const lots = result.rows.filter((r) => r.byLot).map((r) => ({ entryId: r.entryId, rank: r.rank }));
    await this.audit.record(
      {
        action: 'group.autoLot',
        entity: 'Group',
        entityId: groupId,
        before: { lots: previous.filter((r) => r.byLot).sort((x, y) => (x.rank ?? 0) - (y.rank ?? 0)).map((r) => ({ entryId: r.entryId, rank: r.rank })) },
        after: { drawId: group.drawId, groupCode: group.code, lots },
      },
      tx,
    );
  }
}
