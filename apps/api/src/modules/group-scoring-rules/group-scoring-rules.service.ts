import { ConflictException, Injectable } from '@nestjs/common';
import { type GroupScoringRule, UnfinishedMatchScoring } from '@kamito/db';
import { AuditService } from '../../common/audit/audit.service.js';
import { type CatalogConfig, CatalogCrudService, type CrudDelegate,
  type UsageChecks, type Tx } from '../../common/crud/catalog-crud.js';
import { resolveDefaultFlag } from '../../common/crud/default-flag.js';
import { defaultRowConflict } from '../../common/crud/delete-guard.js';
import { booleanFilter } from '../../common/crud/prisma-list-query.js';
import { assertRuleFieldsUnchanged, CATALOG_FIELD_LOCKED_TEXT, DRAWN_SUB_EVENTS, isRulesLocked, lockedFieldErrors, ruleView } from '../../common/crud/rule-catalog-lock.js';
import { fieldError } from '../../common/validation/parse-body.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const GROUP_SCORING_RULE_LIST_SPEC = {
  sortable: ['name', 'pointsWin', 'isDefault', 'createdAt'],
  defaultSort: { field: 'name', direction: 'asc' },
  searchFields: ['name', 'nameEn'],
  filters: { isActive: booleanFilter('isActive'), isDefault: booleanFilter('isDefault') },
} as const;

const LOCKED_FIELDS = ['pointsWin', 'pointsLoss', 'pointsWalkoverLoss', 'pointsUnfinishedLoss', 'pointsDisqualifiedLoss', 'unfinishedMatchScoring', 'awardedGamePoints', 'tiebreakers', 'autoDrawLots'] as const;

function groupScoringRuleLocked(changed: string[]): ConflictException {
  return new ConflictException({
    code: 'GROUP_SCORING_RULE_LOCKED',
    message: 'Luật này đang dùng ở nội dung đã có bốc thăm nên không đổi được cách tính điểm. Hãy tạo luật mới với cách tính cần dùng.',
    fields: lockedFieldErrors(changed, CATALOG_FIELD_LOCKED_TEXT),
  });
}

interface RuleInput {
  isDefault?: boolean;
  isActive?: boolean;
  unfinishedMatchScoring?: UnfinishedMatchScoring;
  awardedGamePoints?: number | null;
  autoDrawLots?: boolean;
  tiebreakers?: readonly string[];
}

@Injectable()
export class GroupScoringRulesService extends CatalogCrudService<GroupScoringRule> {
  protected readonly config: CatalogConfig = {
    entity: 'GroupScoringRule',
    auditPrefix: 'groupScoringRule',
    notFoundCode: 'GROUP_SCORING_RULE_NOT_FOUND',
    defaultLockName: 'GroupScoringRule.default',
    listSpec: GROUP_SCORING_RULE_LIST_SPEC,
    // Residual (legacy only): the default-rule fallback of a GROUP_KNOCKOUT row with a null rule is not counted as a reference.
    include: { _count: { select: { subEvents: DRAWN_SUB_EVENTS } } },
  };

  constructor(prisma: PrismaService, audit: AuditService) {
    super(prisma, audit);
  }

  protected delegate(db: Tx): CrudDelegate<GroupScoringRule> {
    return db.groupScoringRule;
  }

  protected override async prepare(tx: Tx, input: RuleInput, existing: GroupScoringRule | null) {
    const mode = input.unfinishedMatchScoring ?? existing?.unfinishedMatchScoring;
    const awarded = input.awardedGamePoints !== undefined ? input.awardedGamePoints : (existing?.awardedGamePoints ?? null);
    if (mode === UnfinishedMatchScoring.AWARD_REMAINING_TO_WINNER && awarded === null) {
      throw fieldError('awardedGamePoints', 'Nhập số ván cộng cho người thắng');
    }
    const autoLots = input.autoDrawLots ?? existing?.autoDrawLots ?? false;
    const criteria = input.tiebreakers ?? (existing?.tiebreakers as readonly string[] | undefined) ?? [];
    if (autoLots && !criteria.includes('DRAW_OF_LOTS')) {
      throw fieldError('autoDrawLots', 'Thêm tiêu chí “Bốc thăm” vào danh sách tiêu chí trước');
    }
    if (autoLots && criteria[criteria.length - 1] !== 'DRAW_OF_LOTS') {
      throw fieldError('autoDrawLots', 'Đưa tiêu chí “Bốc thăm” xuống cuối danh sách, vì các tiêu chí sau nó không còn được xét');
    }
    const isDefault = await resolveDefaultFlag(tx, 'GroupScoringRule.default', tx.groupScoringRule, input, existing);
    const data = {
      ...input,
      ...(mode === UnfinishedMatchScoring.COUNT_PLAYED_ONLY && { awardedGamePoints: null }),
      ...(isDefault !== undefined && { isDefault }),
    };
    if (existing && isRulesLocked(existing as { _count?: object })) {
      // A policy that is still unset stays settable: it is how BTC unblocks WITHDRAWAL_POLICY_MISSING.
      const fields = existing.withdrawalPolicy === null ? LOCKED_FIELDS : [...LOCKED_FIELDS, 'withdrawalPolicy'];
      assertRuleFieldsUnchanged(data, existing, fields, groupScoringRuleLocked);
    }
    return data;
  }

  protected override assertDeletable(row: GroupScoringRule): void {
    if (row.isDefault) throw defaultRowConflict();
  }

  protected override usage(tx: Tx, row: GroupScoringRule): UsageChecks {
    return { subEvents: () => tx.subEvent.count({ where: { groupScoringRuleId: row.id } }) };
  }

  protected override toView(row: GroupScoringRule) {
    return { ...ruleView(row as GroupScoringRule & { _count?: object }), withdrawalPolicyMissing: row.withdrawalPolicy === null };
  }
}
