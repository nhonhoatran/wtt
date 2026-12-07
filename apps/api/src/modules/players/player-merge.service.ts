import { ConflictException, Injectable } from '@nestjs/common';
import { findOrCreateCompetitor, lockPlayersForUpdate, lockSubEventsInOrder, orderPairIds, refreshCompetitorNames, type Prisma } from '@kamito/db';
import { AuditService } from '../../common/audit/audit.service.js';
import { CommittedWriteRunner } from '../../common/write/committed-write-runner.js';
import { moveMemberships } from '../memberships/membership-merge.js';
import { MERGE_UNIT_STINTS_KEPT_WARNING, moveUnitStints } from '../units/player-unit-history-merge.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RANKING_SNAPSHOT_REBUILD_SUGGESTED } from '../ranking-jobs/ranking-enqueue.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { loadPlayerTagContext } from '../revalidation/public-tag-context.js';
import type { MergeBody } from './player-dtos.js';
import { PlayerIdentityService } from './player-identity.service.js';
import { lockAccountLinkRows, moveAccountLinks } from './player-merge-account-links.js';
import { affectedSubEventIds, analyseMerge, toPreviewView } from './player-merge-preview.js';

type Tx = Prisma.TransactionClient;

@Injectable()
export class PlayerMergeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly committed: CommittedWriteRunner,
    private readonly audit: AuditService,
    private readonly identity: PlayerIdentityService,
  ) {}

  async preview(targetId: string, sourceId: string) {
    return toPreviewView(await analyseMerge(this.prisma, targetId, sourceId));
  }

  async merge(body: MergeBody) {
    const { targetId, sourceId, reason } = body;
    return this.committed.run(async (tx) => {
      // Lock order: sub-events by id, then players by id (same as entry writers).
      const members = [targetId, sourceId];
      const planned = await affectedSubEventIds(tx, members);
      await lockSubEventsInOrder(tx, planned);
      await lockPlayersForUpdate(tx, members);
      const current = await affectedSubEventIds(tx, members);
      if (current.join() !== planned.join()) {
        throw new ConflictException({ code: 'MERGE_RETRY', message: 'Dữ liệu vừa thay đổi, hãy thử lại' });
      }
      await lockAccountLinkRows(tx, members);
      const analysis = await analyseMerge(tx, targetId, sourceId);
      if (!analysis.canMerge) {
        throw new ConflictException({
          code: 'MERGE_CONFLICT',
          message: analysis.conflicts[0]?.message ?? 'Không gộp được hai hồ sơ này',
          issues: analysis.conflicts,
        });
      }

      const affected = await tx.entry.findMany({
        where: {
          competitor: { OR: [{ playerId: sourceId }, { pair: { OR: [{ playerAId: sourceId }, { playerBId: sourceId }] } }] },
        },
        select: { id: true },
      });
      const movedEntryIds = affected.map((entry) => entry.id);
      await this.moveSingles(tx, targetId, sourceId);
      const pairMoves = await this.movePairs(tx, targetId, sourceId);
      const teamMoves = await this.moveTeamRows(tx, targetId, sourceId);
      const unitStints = await moveUnitStints(tx, targetId, sourceId);
      const identityMoved = await this.identity.moveIdentity(tx, sourceId, targetId);
      const memberships = await moveMemberships(tx, targetId, sourceId);
      const { claimMoves, registrationMoves } = await moveAccountLinks(tx, targetId, sourceId);
      await refreshCompetitorNames(tx, targetId);
      const rebuildSuggested = await this.moveRankingRows(tx, targetId, sourceId);
      await tx.player.update({ where: { id: sourceId }, data: { mergedIntoId: targetId, mergedAt: new Date(), isActive: false } });

      await this.audit.record(
        {
          action: 'player.merge',
          entity: 'Player',
          entityId: targetId,
          reason,
          before: { sourceId, sourceCode: analysis.source.code, sourceName: analysis.source.fullName, entryIds: movedEntryIds, pairIds: pairMoves.map((move) => move.fromPairId) },
          after: { targetId, targetCode: analysis.target.code, entryIds: movedEntryIds, pairs: pairMoves, teams: teamMoves, unitStints, identityMoved, memberships, claimMoves, registrationMoves },
        },
        tx,
      );
      return {
        data: { targetId, sourceId, movedEntries: movedEntryIds.length, movedPairs: pairMoves.length, movedTeams: teamMoves.length, movedUnitStints: unitStints.moved },
        rankingSubEventIds: planned,
        warnings: [...(rebuildSuggested ? [RANKING_SNAPSHOT_REBUILD_SUGGESTED] : []), ...(unitStints.kept > 0 ? [MERGE_UNIT_STINTS_KEPT_WARNING] : [])],
        tags: async () => CACHE_TAGS['player.merge'](await loadPlayerTagContext(this.prisma, [targetId, sourceId])),
      };
    });
  }

  /**
   * AUTO rows of the source are rebuilt from the moved entries by the recompute; MANUAL rows follow the player.
   * Returns true when ranking data of the source existed: snapshots keep the old player, so a new draft should be built.
   */
  private async moveRankingRows(tx: Tx, targetId: string, sourceId: string): Promise<boolean> {
    await tx.rankingPointsEarned.deleteMany({ where: { playerId: sourceId, source: 'AUTO' } });
    const moved = await tx.rankingPointsEarned.updateMany({ where: { playerId: sourceId }, data: { playerId: targetId } });
    const inSnapshots = await tx.rankingSnapshotRow.count({ where: { playerId: sourceId } });
    return moved.count > 0 || inSnapshots > 0;
  }

  private async moveSingles(tx: Tx, targetId: string, sourceId: string): Promise<void> {
    const competitor = await tx.competitor.findUnique({ where: { playerId: sourceId }, select: { id: true } });
    if (!competitor) return;
    if ((await tx.entry.count({ where: { competitorId: competitor.id } })) > 0) {
      const into = await findOrCreateCompetitor(tx, [targetId]);
      await tx.entry.updateMany({ where: { competitorId: competitor.id }, data: { competitorId: into.id } });
    }
    await tx.competitor.delete({ where: { id: competitor.id } });
  }

  /**
   * Team memberships, tie line-up slots and captaincies follow the player. A team holding both keeps one membership
   * (the target's); line-up rows are keyed by slot, so they are re-pointed as they are.
   */
  private async moveTeamRows(tx: Tx, targetId: string, sourceId: string) {
    const memberships = await tx.teamMember.findMany({ where: { playerId: sourceId }, select: { teamId: true } });
    const moves: { teamId: string; duplicate: boolean }[] = [];
    for (const { teamId } of memberships) {
      const duplicate = (await tx.teamMember.count({ where: { teamId, playerId: targetId } })) > 0;
      if (duplicate) await tx.teamMember.delete({ where: { teamId_playerId: { teamId, playerId: sourceId } } });
      else await tx.teamMember.update({ where: { teamId_playerId: { teamId, playerId: sourceId } }, data: { playerId: targetId } });
      moves.push({ teamId, duplicate });
    }
    await tx.teamTieLineup.updateMany({ where: { playerId: sourceId }, data: { playerId: targetId } });
    await tx.team.updateMany({ where: { captainPlayerId: sourceId }, data: { captainPlayerId: targetId } });
    return moves;
  }

  /** Pair (source, X) becomes (target, X); an existing (target, X) absorbs its entries instead. */
  private async movePairs(tx: Tx, targetId: string, sourceId: string) {
    const pairs = await tx.pair.findMany({ where: { OR: [{ playerAId: sourceId }, { playerBId: sourceId }] } });
    const moves: { fromPairId: string; toPairId: string; absorbed: boolean }[] = [];
    for (const pair of pairs) {
      const otherId = pair.playerAId === sourceId ? pair.playerBId : pair.playerAId;
      const [playerAId, playerBId] = orderPairIds(targetId, otherId);
      const existing = await tx.pair.findUnique({ where: { playerAId_playerBId: { playerAId, playerBId } } });
      if (!existing) {
        await tx.pair.update({ where: { id: pair.id }, data: { playerAId, playerBId } });
        moves.push({ fromPairId: pair.id, toPairId: pair.id, absorbed: false });
        continue;
      }
      const competitor = await tx.competitor.findUnique({ where: { pairId: pair.id }, select: { id: true } });
      if (competitor) {
        if ((await tx.entry.count({ where: { competitorId: competitor.id } })) > 0) {
          const into = await findOrCreateCompetitor(tx, [targetId, otherId]);
          await tx.entry.updateMany({ where: { competitorId: competitor.id }, data: { competitorId: into.id } });
        }
        await tx.competitor.delete({ where: { id: competitor.id } });
      }
      await tx.pair.delete({ where: { id: pair.id } });
      moves.push({ fromPairId: pair.id, toPairId: existing.id, absorbed: true });
    }
    return moves;
  }
}
