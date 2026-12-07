import { ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { findOrCreateCompetitor, lockSubEvent, type Prisma } from '@kamito/db';
import type { UserRoleName } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { fieldError } from '../../common/validation/parse-body.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { markRankingDirty } from '../ranking-jobs/ranking-dirty-marker.js';
import { RankingEnqueueService } from '../ranking-jobs/ranking-enqueue.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { loadEntryTagContext } from '../revalidation/public-tag-context.js';
import { RevalidationEnqueueService } from '../revalidation/revalidation-enqueue.service.js';
import type { CreateEntryBody } from './entry-dtos.js';
import { EntryEligibilityService, type EntryIssue } from './entry-eligibility.service.js';
import { resolveCreateUnit } from './entry-unit-fill.js';
import { ENTRY_INCLUDE, entryAuditFields, toEntryView } from './entry-view.js';

type Tx = Prisma.TransactionClient;

export interface EntryCreationResult {
  view: ReturnType<typeof toEntryView>;
  rankingDirty: string[];
  playerIds: string[];
  subEventId: string;
  /** Admin-visible notes known inside the transaction (an ambiguous pair unit). */
  warnings: string[];
}

export const issueSummary = (issues: EntryIssue[]) => issues.map(({ code, message, playerId }) => ({ code, message, playerId }));

/** The one place an Entry is created: used by the admin add-entry route and by registration approval. */
@Injectable()
export class EntryCreationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly eligibility: EntryEligibilityService,
    private readonly ranking: RankingEnqueueService,
    private readonly revalidation: RevalidationEnqueueService,
  ) {}

  /** Transaction body: locks the sub-event first (re-entrant when the caller already holds it). */
  async createInTx(tx: Tx, subEventId: string, body: CreateEntryBody, role: UserRoleName, opts: { newPlayerIds?: string[] } = {}): Promise<EntryCreationResult> {
    await lockSubEvent(tx, subEventId);
    const subEvent = await this.eligibility.loadSubEvent(tx, subEventId);
    if (subEvent.discipline.competitorKind === 'TEAM') {
      throw new UnprocessableEntityException({ code: 'USE_TEAM_ENTRY', message: 'Nội dung đồng đội: thêm đội rồi chọn thành viên, không đăng ký theo VĐV' });
    }
    const stage = body.stage ?? 'MAIN';
    if (stage === 'QUALIFYING' && !subEvent.hasQualifying) throw fieldError('stage', 'Nội dung này không có vòng loại');

    const players = await this.eligibility.loadPlayers(tx, body.playerIds);
    const issues = await this.eligibility.assess(tx, subEvent, players, undefined, { membershipNewIds: opts.newPlayerIds });
    const override = this.eligibility.resolveOverride(issues, body.overrideReason, role);

    const competitor = await findOrCreateCompetitor(tx, body.playerIds);
    const existing = await tx.entry.findUnique({ where: { subEventId_competitorId: { subEventId, competitorId: competitor.id } } });
    if (existing?.status === 'CONFIRMED') {
      throw new ConflictException({ code: 'ALREADY_ENTERED', message: `${competitor.displayName} đã có đăng ký trong nội dung này` });
    }
    const { unitId, warnings } = await resolveCreateUnit(tx, body.unitId, body.playerIds);
    const data = {
      status: 'CONFIRMED' as const,
      stage,
      quotaType: body.quotaType ?? 'DIRECT',
      seed: body.seed ?? null,
      notes: body.notes ?? null,
      unitId,
      eligibilityOverrideReason: override?.reason ?? null,
    };
    const row = existing
      ? await tx.entry.update({ where: { id: existing.id }, data, include: ENTRY_INCLUDE })
      : await tx.entry.create({ data: { subEventId, competitorId: competitor.id, ...data }, include: ENTRY_INCLUDE });

    let rankingDirty: string[] = [];
    if (existing) {
      rankingDirty = await markRankingDirty(tx, [subEventId]);
      await this.audit.record({ action: 'entry.update', entity: 'Entry', entityId: row.id, before: entryAuditFields(existing), after: entryAuditFields(row) }, tx);
    } else {
      await this.audit.record(
        { action: 'entry.create', entity: 'Entry', entityId: row.id, after: { subEventId, competitorId: competitor.id, playerIds: body.playerIds, ...entryAuditFields(row) } },
        tx,
      );
    }
    if (override) {
      await this.audit.record({ action: 'entry.override', entity: 'Entry', entityId: row.id, reason: override.reason, after: { issues: issueSummary(override.issues) } }, tx);
    }
    return { view: toEntryView(row), rankingDirty, playerIds: body.playerIds, subEventId, warnings };
  }

  /** Public tags of a created entry; read after commit. */
  async tags(result: EntryCreationResult): Promise<string[]> {
    return CACHE_TAGS['entry.create'](await loadEntryTagContext(this.prisma, result.subEventId, result.playerIds));
  }

  /** For callers that run their own transaction (registration approval): ranking recompute + public refresh; returns admin-visible warnings. */
  async afterCommit(result: EntryCreationResult): Promise<string[]> {
    const warnings = [...result.warnings, ...(await this.ranking.enqueueRecompute(result.rankingDirty))];
    warnings.push(...(await this.revalidation.enqueue(() => this.tags(result))));
    return warnings;
  }
}
