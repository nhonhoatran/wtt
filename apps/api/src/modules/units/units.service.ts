import { Injectable } from '@nestjs/common';
import type { Unit } from '@kamito/db';
import { UNIT_KINDS } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { type CatalogConfig, CatalogCrudService, type CrudDelegate, type Tx, type UsageChecks } from '../../common/crud/catalog-crud.js';
import { booleanFilter, enumFilter } from '../../common/crud/prisma-list-query.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { profileSlugs } from '../revalidation/public-tag-context.js';

export const UNIT_LIST_SPEC = {
  sortable: ['code', 'name', 'kind', 'createdAt'],
  defaultSort: { field: 'name', direction: 'asc' },
  searchFields: ['code', 'name', 'nameEn'],
  filters: { isActive: booleanFilter('isActive'), kind: enumFilter('kind', UNIT_KINDS) },
} as const;

/** Federation-managed catalog of registering units (Đoàn/Tỉnh, Ngành, CLB). */
@Injectable()
export class UnitsService extends CatalogCrudService<Unit> {
  protected readonly config: CatalogConfig = {
    entity: 'Unit',
    auditPrefix: 'unit',
    notFoundCode: 'UNIT_NOT_FOUND',
    uniqueField: 'code',
    listSpec: UNIT_LIST_SPEC,
  };

  constructor(prisma: PrismaService, audit: AuditService) {
    super(prisma, audit);
  }

  protected delegate(db: Tx): CrudDelegate<Unit> {
    return db.unit;
  }

  /** Only the public profile (unit name and history) shows a unit; a new or deleted unit has no stints yet. */
  protected override async publicTags(op: 'create' | 'update' | 'delete', _before: Unit | null, after: Unit | null): Promise<string[]> {
    if (op !== 'update' || !after) return [];
    const players = await this.prisma.player.findMany({ where: { unitHistory: { some: { unitId: after.id } } }, select: { id: true, slug: true } });
    return CACHE_TAGS['unit.write']({ playerSlugs: players.flatMap(profileSlugs) });
  }

  protected override usage(tx: Tx, row: Unit): UsageChecks {
    return {
      entries: () => tx.entry.count({ where: { unitId: row.id } }),
      teams: () => tx.team.count({ where: { unitId: row.id } }),
      snapshotUnitRows: () => tx.rankingSnapshotUnitRow.count({ where: { unitId: row.id } }),
      history: () => tx.playerUnitHistory.count({ where: { unitId: row.id } }),
    };
  }
}
