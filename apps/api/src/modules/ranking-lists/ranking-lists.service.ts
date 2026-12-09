import { Injectable } from '@nestjs/common';
import type { RankingList } from '@kamito/db';
import { rankingSettings } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { type CatalogConfig, CatalogCrudService, type CrudDelegate, assertExists, type Tx, type UsageChecks } from '../../common/crud/catalog-crud.js';
import { booleanFilter, enumFilter } from '../../common/crud/prisma-list-query.js';
import { fieldError } from '../../common/validation/parse-body.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { AppSettingsService } from '../settings/app-settings.service.js';
import { COMPETITOR_KINDS, GENDER_RULES } from './ranking-list-dtos.js';

export const RANKING_LIST_SPEC = {
  sortable: ['order', 'name', 'code', 'validityDays', 'createdAt'],
  defaultSort: { field: 'order', direction: 'asc' },
  searchFields: ['code', 'name', 'nameEn'],
  filters: {
    isActive: booleanFilter('isActive'),
    competitorKind: enumFilter('competitorKind', COMPETITOR_KINDS),
    genderRule: enumFilter('genderRule', GENDER_RULES),
  },
} as const;

interface ListInput {
  competitorKind?: RankingList['competitorKind'];
  categoryId?: string | null;
  validityDays?: number;
  groupStageByRank?: boolean;
  unitAggregation?: RankingList['unitAggregation'];
  unitTopN?: number | null;
  method?: RankingList['method'];
  unitTableEnabled?: boolean;
}

/** TOP_N needs a player count; checked on the merged value so a PATCH that only flips the rule cannot leave it empty. */
function assertUnitTopN(input: ListInput, existing: RankingList | null): void {
  const aggregation = input.unitAggregation ?? existing?.unitAggregation ?? 'ALL';
  const topN = input.unitTopN !== undefined ? input.unitTopN : (existing?.unitTopN ?? null);
  if (aggregation === 'TOP_N' && topN === null) throw fieldError('unitTopN', 'Nhập số VĐV được tính (1–50)');
}

/** ELO is singles only (E1) and has no unit table (E7); checked on the merged values so a PATCH of one field cannot slip past. */
function assertEloOptions(input: ListInput, existing: RankingList | null): void {
  const method = input.method ?? existing?.method ?? 'PLACEMENT';
  if (method !== 'ELO') return;
  const kind = input.competitorKind ?? existing?.competitorKind;
  if (kind !== 'SINGLES') {
    throw fieldError(input.method !== undefined ? 'method' : 'competitorKind', 'ELO chỉ dùng cho bảng đơn', 'ELO_SINGLES_ONLY');
  }
  const unitTable = input.unitTableEnabled ?? existing?.unitTableEnabled ?? false;
  if (unitTable) throw fieldError('unitTableEnabled', 'Tắt bảng xếp hạng đơn vị khi xếp hạng theo ELO');
}

@Injectable()
export class RankingListsService extends CatalogCrudService<RankingList> {
  protected readonly config: CatalogConfig = {
    entity: 'RankingList',
    auditPrefix: 'ranking.list',
    notFoundCode: 'RANKING_LIST_NOT_FOUND',
    uniqueField: 'code',
    listSpec: RANKING_LIST_SPEC,
    include: { category: { select: { id: true, code: true, name: true } } },
  };

  constructor(
    prisma: PrismaService,
    audit: AuditService,
    private readonly settings: AppSettingsService,
  ) {
    super(prisma, audit);
  }

  protected delegate(db: Tx): CrudDelegate<RankingList> {
    return db.rankingList;
  }

  protected override async prepare(tx: Tx, input: ListInput, existing: RankingList | null) {
    if (input.categoryId) await assertExists(tx.category.count({ where: { id: input.categoryId } }), 'categoryId', 'Nhóm tuổi không tồn tại');
    assertUnitTopN(input, existing);
    assertEloOptions(input, existing);
    if (!existing) return { ...input, validityDays: input.validityDays ?? (await this.settings.get(rankingSettings.defaultValidityDays)) };

    // Only the kind guard lives here; the dirty marks for a rules change are taken by the runner (see rankingTargets).
    if (input.competitorKind !== undefined && input.competitorKind !== existing.competitorKind
      && (await tx.subEvent.count({ where: { rankingListId: existing.id } })) > 0) {
      throw fieldError('competitorKind', 'Bảng đang gắn với nội dung thi đấu nên không đổi được Đơn/Đôi');
    }
    return { ...input };
  }

  protected override async publicTags(op: 'create' | 'update' | 'delete', before: RankingList | null, after: RankingList | null): Promise<string[]> {
    return CACHE_TAGS['rankingList.write']({ codes: [...new Set([before?.code, after?.code].filter((code): code is string => Boolean(code)))] });
  }

  protected override usage(tx: Tx, row: RankingList): UsageChecks {
    return {
      subEvents: () => tx.subEvent.count({ where: { rankingListId: row.id } }),
      pointsEarned: () => tx.rankingPointsEarned.count({ where: { rankingListId: row.id } }),
      snapshots: () => tx.rankingSnapshot.count({ where: { rankingListId: row.id } }),
    };
  }

  /** Validity or group-stage rules changed: every sub-event assigned to the list owes a recompute. Marked in id order and queued by the runner. Any other edit queues nothing. */
  protected override async rankingTargets(tx: Tx, before: RankingList, after: RankingList): Promise<string[]> {
    if (before.validityDays === after.validityDays && before.groupStageByRank === after.groupStageByRank) return [];
    return (await tx.subEvent.findMany({ where: { rankingListId: after.id }, select: { id: true }, orderBy: { id: 'asc' } })).map((row) => row.id);
  }
}
