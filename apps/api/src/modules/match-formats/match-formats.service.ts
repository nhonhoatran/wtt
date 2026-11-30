import { ConflictException, Injectable } from '@nestjs/common';
import type { MatchFormat } from '@kamito/db';
import { AuditService } from '../../common/audit/audit.service.js';
import { type CatalogConfig, CatalogCrudService, type CrudDelegate,
  type UsageChecks, type Tx } from '../../common/crud/catalog-crud.js';
import { resolveDefaultFlag } from '../../common/crud/default-flag.js';
import { defaultRowConflict } from '../../common/crud/delete-guard.js';
import { booleanFilter } from '../../common/crud/prisma-list-query.js';
import { assertRuleFieldsUnchanged, CATALOG_FIELD_LOCKED_TEXT, DRAWN_SUB_EVENTS, isRulesLocked, lockedFieldErrors, ruleView } from '../../common/crud/rule-catalog-lock.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const MATCH_FORMAT_LIST_SPEC = {
  sortable: ['name', 'bestOf', 'pointsPerGame', 'estimatedMinutes', 'isDefault', 'createdAt'],
  defaultSort: { field: 'name', direction: 'asc' },
  searchFields: ['name', 'nameEn'],
  filters: { isActive: booleanFilter('isActive'), isDefault: booleanFilter('isDefault') },
} as const;

const LOCKED_FIELDS = ['bestOf', 'pointsPerGame', 'winBy'] as const;

function matchFormatLocked(changed: string[]): ConflictException {
  const message = 'Thể thức này đang dùng ở nội dung đã có bốc thăm nên không đổi được số ván và điểm. Hãy tạo thể thức mới với thông số cần dùng.';
  return new ConflictException({
    code: 'MATCH_FORMAT_LOCKED',
    message,
    fields: lockedFieldErrors(changed, CATALOG_FIELD_LOCKED_TEXT),
  });
}

@Injectable()
export class MatchFormatsService extends CatalogCrudService<MatchFormat> {
  protected readonly config: CatalogConfig = {
    entity: 'MatchFormat',
    auditPrefix: 'matchFormat',
    notFoundCode: 'MATCH_FORMAT_NOT_FOUND',
    defaultLockName: 'MatchFormat.default',
    listSpec: MATCH_FORMAT_LIST_SPEC,
    // Locked while a drawn sub-event, a draw or a round override points at the format. A format edit racing the first draw of a
    // referencing sub-event is left open on purpose: that draw is DRAFT and no match is validated before publish.
    include: { _count: { select: { subEvents: DRAWN_SUB_EVENTS, draws: true, rounds: true } } },
  };

  constructor(prisma: PrismaService, audit: AuditService) {
    super(prisma, audit);
  }

  protected delegate(db: Tx): CrudDelegate<MatchFormat> {
    return db.matchFormat;
  }

  protected override async prepare(tx: Tx, input: { isDefault?: boolean; isActive?: boolean }, existing: MatchFormat | null) {
    const isDefault = await resolveDefaultFlag(tx, 'MatchFormat.default', tx.matchFormat, input, existing);
    const data = { ...input, ...(isDefault !== undefined && { isDefault }) };
    if (existing && isRulesLocked(existing as { _count?: object })) assertRuleFieldsUnchanged(data, existing, LOCKED_FIELDS, matchFormatLocked);
    return data;
  }

  protected override toView(row: MatchFormat) {
    return ruleView(row as MatchFormat & { _count?: object });
  }

  protected override assertDeletable(row: MatchFormat): void {
    if (row.isDefault) throw defaultRowConflict();
  }

  protected override usage(tx: Tx, row: MatchFormat): UsageChecks {
    // Round and Draw foreign keys are ON DELETE SET NULL, so without these a deleted format would silently change a round's rules.
    return {
      subEvents: () => tx.subEvent.count({ where: { matchFormatId: row.id } }),
      rounds: () => tx.round.count({ where: { matchFormatId: row.id } }),
      draws: () => tx.draw.count({ where: { matchFormatId: row.id } }),
    };
  }
}
