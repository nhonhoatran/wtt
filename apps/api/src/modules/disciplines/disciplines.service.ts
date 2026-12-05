import { ConflictException, Injectable } from '@nestjs/common';
import { CompetitorKind, type Discipline, GenderRule } from '@kamito/db';
import { AuditService } from '../../common/audit/audit.service.js';
import { type CatalogConfig, CatalogCrudService, type CrudDelegate,
  type UsageChecks, type Tx } from '../../common/crud/catalog-crud.js';
import { booleanFilter, enumFilter } from '../../common/crud/prisma-list-query.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { loadSubEventUsage } from '../revalidation/catalog-tag-context.js';
import { lockDisciplineForKindChange } from './discipline-kind-lock.js';

export const DISCIPLINE_LIST_SPEC = {
  sortable: ['order', 'name', 'code', 'createdAt'],
  defaultSort: { field: 'order', direction: 'asc' },
  searchFields: ['code', 'name', 'nameEn'],
  filters: {
    competitorKind: enumFilter('competitorKind', Object.values(CompetitorKind)),
    genderRule: enumFilter('genderRule', Object.values(GenderRule)),
    isActive: booleanFilter('isActive'),
  },
} as const;

@Injectable()
export class DisciplinesService extends CatalogCrudService<Discipline> {
  protected readonly config: CatalogConfig = {
    entity: 'Discipline',
    auditPrefix: 'discipline',
    notFoundCode: 'DISCIPLINE_NOT_FOUND',
    uniqueField: 'code',
    listSpec: DISCIPLINE_LIST_SPEC,
  };

  constructor(prisma: PrismaService, audit: AuditService) {
    super(prisma, audit);
  }

  protected delegate(db: Tx): CrudDelegate<Discipline> {
    return db.discipline;
  }

  protected override async publicTags(op: 'create' | 'update' | 'delete', before: Discipline | null, after: Discipline | null): Promise<string[]> {
    if (op !== 'update') return [];
    return CACHE_TAGS['discipline.write'](await loadSubEventUsage(this.prisma, { disciplineId: after!.id }));
  }

  /** The kind (singles/doubles/team) shapes every entry and rule of its sub-events, so it is frozen once one exists. */
  protected override async prepare(tx: Tx, input: object, existing: Discipline | null): Promise<Record<string, unknown>> {
    const kind = (input as { competitorKind?: CompetitorKind }).competitorKind;
    if (existing && kind !== undefined && kind !== existing.competitorKind) {
      // FOR UPDATE (not the catalog's NO KEY UPDATE): it waits for an uncommitted sub-event insert, whose FK holds KEY SHARE.
      await lockDisciplineForKindChange(tx, existing.id);
      if ((await tx.subEvent.count({ where: { disciplineId: existing.id } })) > 0) {
        const message = 'Đã có nội dung dùng môn này, không đổi loại đơn/đôi/đồng đội được';
        throw new ConflictException({ code: 'DISCIPLINE_IN_USE', message, fields: { competitorKind: message } });
      }
    }
    return { ...input };
  }

  protected override usage(tx: Tx, row: Discipline): UsageChecks {
    return { subEvents: () => tx.subEvent.count({ where: { disciplineId: row.id } }) };
  }
}
