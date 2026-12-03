import { ConflictException, Injectable } from '@nestjs/common';
import { competitorPlayerIds, entriesInLockedDraw, lockSubEvent, type Prisma } from '@kamito/db';
import type { UserRoleName } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { fieldError } from '../../common/validation/parse-body.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { markRankingDirty } from '../ranking-jobs/ranking-dirty-marker.js';
import { RankingEnqueueService } from '../ranking-jobs/ranking-enqueue.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { loadEntryTagContext } from '../revalidation/public-tag-context.js';
import { RevalidationEnqueueService } from '../revalidation/revalidation-enqueue.service.js';
import { teamReconfirmIssues } from '../teams/team-entry.service.js';
import { clearUnstartedTieRows } from '../teams/team-tie-rows-cleanup.js';
import type { CreateEntryBody, UpdateEntryBody } from './entry-dtos.js';
import { EntryCreationService, issueSummary } from './entry-creation.service.js';
import { EntryEligibilityService } from './entry-eligibility.service.js';
import { DRAFT_DRAW_WARNING, entryNotFound, mapSeedConflict, PUBLISHED_DRAW_HINT } from './entry-errors.js';
import { ENTRY_INCLUDE, entryAuditFields, toEntryView } from './entry-view.js';

type Tx = Prisma.TransactionClient;

@Injectable()
export class EntriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly eligibility: EntryEligibilityService,
    private readonly ranking: RankingEnqueueService,
    private readonly revalidation: RevalidationEnqueueService,
    private readonly creation: EntryCreationService,
  ) {}

  async create(subEventId: string, body: CreateEntryBody, role: UserRoleName) {
    try {
      const created = await this.prisma.$transaction((tx) => this.creation.createInTx(tx, subEventId, body, role));
      return { data: created.view, warnings: await this.creation.afterCommit(created) };
    } catch (error) {
      throw mapSeedConflict(error, body.seed);
    }
  }

  async update(id: string, body: UpdateEntryBody, role: UserRoleName) {
    let rankingDirty: string[] = [];
    const changed: { subEventId: string; playerIds: string[] }[] = [];
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const probe = await tx.entry.findUnique({ where: { id }, select: { subEventId: true } });
        if (!probe) throw entryNotFound();
        await lockSubEvent(tx, probe.subEventId);
        const entry = await tx.entry.findUnique({ where: { id }, include: { competitor: { include: { pair: true } } } });
        if (!entry) throw entryNotFound();
        const subEvent = await this.eligibility.loadSubEvent(tx, entry.subEventId);

        const data: Prisma.EntryUncheckedUpdateInput = {};
        const warnings: string[] = [];
        if (body.stage !== undefined && body.stage !== entry.stage) {
          if (body.stage === 'QUALIFYING' && !subEvent.hasQualifying) throw fieldError('stage', 'Nội dung này không có vòng loại');
          await this.guardStageChange(tx, [id]);
          data.stage = body.stage;
        }
        if (body.quotaType !== undefined && body.quotaType !== entry.quotaType) data.quotaType = body.quotaType;
        if (body.seed !== undefined && body.seed !== entry.seed) {
          if (entry.status === 'WITHDRAWN' && body.status !== 'CONFIRMED') {
            throw fieldError('seed', 'Khôi phục đăng ký trước khi đổi hạt giống', 'ENTRY_WITHDRAWN');
          }
          data.seed = body.seed;
        }
        if (body.notes !== undefined && body.notes !== entry.notes) data.notes = body.notes;

        let override: ReturnType<EntryEligibilityService['resolveOverride']> = null;
        if (body.status === 'WITHDRAWN' && entry.status === 'CONFIRMED') {
          await this.guardWithdraw(tx, [id], warnings);
          data.status = 'WITHDRAWN';
          data.seed = null;
        } else if (body.status === 'CONFIRMED' && entry.status === 'WITHDRAWN') {
          // A team has no player-count rule: its members are re-checked against the other teams, then capacity.
          const issues =
            subEvent.discipline.competitorKind === 'TEAM'
              ? await teamReconfirmIssues(tx, this.eligibility, subEvent, id)
              : await this.eligibility.assess(tx, subEvent, await this.eligibility.loadPlayers(tx, competitorPlayerIds(entry.competitor)), id);
          override = this.eligibility.resolveOverride(issues, body.overrideReason, role);
          data.status = 'CONFIRMED';
          if (override) data.eligibilityOverrideReason = override.reason;
        }

        if (!Object.keys(data).length) {
          return { data: toEntryView(await tx.entry.findUniqueOrThrow({ where: { id }, include: ENTRY_INCLUDE })), warnings };
        }
        const row = await tx.entry.update({ where: { id }, data, include: ENTRY_INCLUDE });
        changed.push({ subEventId: entry.subEventId, playerIds: competitorPlayerIds(entry.competitor) });
        if (data.status) rankingDirty = await markRankingDirty(tx, [entry.subEventId]);
        const before = entryAuditFields(entry);
        const after = entryAuditFields(row);
        const keys = (Object.keys(after) as (keyof typeof after)[]).filter((key) => before[key] !== after[key]);
        await this.audit.record(
          {
            action: 'entry.update',
            entity: 'Entry',
            entityId: id,
            before: Object.fromEntries(keys.map((key) => [key, before[key]])),
            after: Object.fromEntries(keys.map((key) => [key, after[key]])),
          },
          tx,
        );
        if (override) {
          await this.audit.record({ action: 'entry.override', entity: 'Entry', entityId: id, reason: override.reason, after: { issues: issueSummary(override.issues) } }, tx);
        }
        return { data: toEntryView(row), warnings };
      });
      result.warnings.push(...(await this.ranking.enqueueRecompute(rankingDirty)));
      if (changed[0]) result.warnings.push(...(await this.refreshPublic('entry.update', changed[0].subEventId, changed[0].playerIds)));
      return result;
    } catch (error) {
      throw mapSeedConflict(error, body.seed);
    }
  }

  private refreshPublic(mutation: 'entry.create' | 'entry.update', subEventId: string, playerIds: string[]) {
    return this.revalidation.enqueue(async () => CACHE_TAGS[mutation](await loadEntryTagContext(this.prisma, subEventId, playerIds)));
  }

  /** Withdrawing from a published draw would break the bracket; a draft draw only needs a redraw. */
  async guardWithdraw(tx: Tx, entryIds: string[], warnings: string[]): Promise<void> {
    const { locked, draft } = await entriesInLockedDraw(tx, entryIds);
    if (locked.length) {
      const message = locked.length > 1 ? `${locked.length} đăng ký đang trong nhánh đã công bố. Dùng 'Rút khỏi nhánh' ở tab Bốc thăm` : PUBLISHED_DRAW_HINT;
      throw new ConflictException({ code: 'ENTRY_IN_PUBLISHED_DRAW', message });
    }
    if (draft.length) warnings.push(DRAFT_DRAW_WARNING);
    // Team ties of a draft draw: drop the withdrawn team's unstarted line-ups (no-op for singles/doubles).
    for (const entryId of entryIds) await clearUnstartedTieRows(tx, entryId);
  }

  /** The published draw keeps the entry in its old stage's bracket, so the stage cannot change under it. */
  async guardStageChange(tx: Tx, entryIds: string[]): Promise<void> {
    const { locked } = await entriesInLockedDraw(tx, entryIds);
    if (locked.length) {
      throw new ConflictException({
        code: 'ENTRY_IN_PUBLISHED_DRAW',
        message: 'Đăng ký đang trong nhánh đã công bố, không đổi được giai đoạn. Rút khỏi nhánh hoặc bỏ công bố nhánh trước',
      });
    }
  }
}
