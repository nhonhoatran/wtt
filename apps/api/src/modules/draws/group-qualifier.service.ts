import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { deriveMatches, fillGroupPlaces } from '@kamito/competition-engine';
import { isStructureLocked, lockGroups, type Group, type Prisma } from '@kamito/db';
import { AuditService } from '../../common/audit/audit.service.js';
import { CommittedWriteRunner } from '../../common/write/committed-write-runner.js';
import { loadBestPlaced, type BestPlacedTable, type GroupOverride } from '../groups/best-placed-loader.js';
import { GroupStandingsService } from '../groups/group-standings.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { releaseScheduleSlots } from '../scheduling/release-schedule-slots.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { FIRST_ROUND_REMATCH, fillBestPlaced, type BestPlacedFill } from './best-placed-fill.js';
import { syncDerivedMatches } from './draw-derived-sync.js';
import { conflict, invalid, runEngine, structureLocked } from './draw-errors.js';
import { bumpVersion, loadDrawLocked } from './draw-lock.js';
import { toPositionData, writePositions } from './draw-position-io.js';
import { loadPlacementTagContext } from './draw-tag-context.js';
import { exchangeGroupPlacesByUnit } from './group-place-units.js';
import { toDrawSummary } from './draw-view.js';
import { settlePendingWalkovers } from './knockout-walkover.js';

type Tx = Prisma.TransactionClient;

const notFinal = (table: BestPlacedTable, why: string, extra: Record<string, unknown> = {}) =>
  conflict('BEST_PLACED_NOT_FINAL', `Chưa xếp được hạng ${table.place} tốt nhất: ${why}.`, extra);

@Injectable()
export class GroupQualifierService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly committed: CommittedWriteRunner,
    private readonly audit: AuditService,
    private readonly standings: GroupStandingsService,
  ) {}

  /**
   * Fresh standings of every group (not the stored rows, so a stale table can never be placed): who holds each
   * `${group}:${place}` slot, plus the fresh rows the best-placed table is ranked from.
   */
  private async freshPlaces(tx: Tx, groups: Group[], advance: number) {
    const entryByPlace = new Map<string, string>();
    const overrides = new Map<string, GroupOverride>();
    const unfinished: string[] = [];
    const tied: string[] = [];
    for (const group of groups) {
      const result = await this.standings.compute(tx, group.id);
      overrides.set(group.id, { rows: result.rows, complete: result.complete });
      if (!result.complete) {
        unfinished.push(group.code);
        continue;
      }
      const qualified = result.rows.filter((r) => r.qualified);
      for (let place = 1; place <= advance; place++) {
        const row = qualified[place - 1];
        if (!row) {
          tied.push(group.code);
          break;
        }
        entryByPlace.set(`${group.code}:${place}`, row.entryId);
      }
    }
    return { entryByPlace, overrides, unfinished, tied };
  }

  /**
   * Fills the GROUP_PLACE slots of the MAIN draw with the entries that finished in the advancing places of each group and,
   * when the draw has best-placed slots, the BEST_PLACED slots with the best entries of the next place.
   */
  async place(drawId: string, expectedVersion: number) {
    return this.committed.run(
      async (tx) => {
        const draw = await loadDrawLocked(tx, drawId, expectedVersion);
        const subEvent = await tx.subEvent.findUniqueOrThrow({ where: { id: draw.subEventId }, select: { format: true } });
        if (draw.kind !== 'MAIN' || subEvent.format !== 'GROUP_KNOCKOUT') {
          throw invalid('KIND_NOT_ALLOWED', 'Chỉ xếp đội đi tiếp vào nhánh chính của nội dung có vòng bảng');
        }
        const rows = await tx.bracketPosition.findMany({ where: { drawId }, orderBy: { position: 'asc' } });
        if (!rows.some((r) => r.source === 'GROUP_PLACE' || r.source === 'BEST_PLACED')) {
          throw conflict('NO_GROUP_PLACE_SLOTS', 'Nhánh chính không còn ô nào chờ đội đi tiếp từ bảng');
        }

        const groupDraw = await tx.draw.findUnique({ where: { subEventId_kind: { subEventId: draw.subEventId, kind: 'GROUP' } } });
        if (!groupDraw || groupDraw.advancePerGroup === null) throw conflict('GROUP_DRAW_MISSING', 'Chưa có nhánh vòng bảng');
        await lockGroups(tx, groupDraw.id);
        const groups = await tx.group.findMany({ where: { drawId: groupDraw.id }, orderBy: { order: 'asc' } });

        const { entryByPlace, overrides, unfinished, tied } = await this.freshPlaces(tx, groups, groupDraw.advancePerGroup);
        const best = await loadBestPlaced(tx, groupDraw.id, overrides);
        if (unfinished.length) {
          throw best ? notFinal(best, 'còn bảng chưa đấu xong', { pendingGroups: unfinished }) : conflict('GROUPS_NOT_FINISHED', 'Một số bảng chưa đấu xong', { pendingGroups: unfinished });
        }
        if (tied.length) throw conflict('MANUAL_TIEBREAK_PENDING', 'Một số bảng còn hòa cần xếp hạng tay', { groups: tied });
        if (best && !best.result.final) {
          const names = best.undecidedGroups.join(', ');
          throw notFinal(best, names ? `bảng ${names} còn hòa cần xếp tay` : 'còn bảng chưa đấu xong', { groups: best.undecidedGroups });
        }

        const placementSeed = randomBytes(16).toString('hex');
        const fill: BestPlacedFill | null = best
          ? runEngine(() => fillBestPlaced({ positions: rows.map(toPositionData), table: best, groupCodes: groups.map((g) => g.code), placementSeed }))
          : null;
        const seated = fill?.positions ?? rows.map(toPositionData);
        const units = draw.separateByUnit ? await exchangeGroupPlacesByUnit(tx, { positions: seated, groupCodes: groups.map((g) => g.code), entryByPlace, fill }) : null;
        const filled = runEngine(() => fillGroupPlaces(units?.positions ?? seated, entryByPlace));
        const derived = runEngine(() => deriveMatches({ positions: filled, size: rows.length, scopeKey: 'S1', section: 1 }));
        // Spare reserved slots became BYE: the bracket is rebuilt (valid because no MAIN match can have started).
        const rebuild = (fill?.spareSlots ?? 0) > 0;
        if (rebuild && (await isStructureLocked(tx, drawId))) throw structureLocked();
        await writePositions(tx, rows, filled);
        await syncDerivedMatches(tx, drawId, 'S1', derived.matches, rebuild ? 'full' : 'fill');
        // A first-round match that became a BYE no longer needs its schedule slot.
        if (rebuild) await releaseScheduleSlots(tx, { drawId, resultType: 'BYE' });
        if (rebuild && draw.status === 'PUBLISHED') await settlePendingWalkovers(tx, drawId);
        const updated = await bumpVersion(tx, drawId);
        const warnings = fill && fill.firstRoundClashes > 0 ? [FIRST_ROUND_REMATCH] : [];
        await this.audit.record(
          {
            action: 'draw.placeGroupQualifiers',
            entity: 'Draw',
            entityId: drawId,
            after: {
              version: updated.version,
              groupDrawId: groupDraw.id,
              places: Object.fromEntries(entryByPlace),
              ...(units && { unitExchanges: units.exchanges }),
              ...(fill && {
                bestPlaced: fill.bestPlaced,
                exchanges: fill.exchanges,
                placementSeed,
                firstRoundClashes: fill.firstRoundClashes,
                spareByeSlots: fill.spareSlots,
                ...(warnings.length > 0 && { warnings }),
              }),
            },
          },
          tx,
        );
        const entryIds = [...entryByPlace.values(), ...(fill?.bestPlaced.map((b) => b.entryId) ?? [])];
        return {
          data: toDrawSummary(updated, await isStructureLocked(tx, drawId)),
          warnings,
          // A draft draw has no public pages yet.
          ...(draw.status === 'PUBLISHED' && { tags: async () => CACHE_TAGS['draw.placeQualifiers'](await loadPlacementTagContext(this.prisma, drawId, entryIds)) }),
        };
      },
      { timeout: 30_000 },
    );
  }
}
