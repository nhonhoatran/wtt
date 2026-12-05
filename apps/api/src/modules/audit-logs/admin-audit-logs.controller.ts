import { Controller, Get, Query } from '@nestjs/common';
import { PaginationLimitsService } from '../../common/pagination/pagination-limits.js';
import { parsePaginationQuery } from '../../common/pagination/pagination-query.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { AuditLogQueryService } from './audit-log-query.service.js';

const RULES = { sortable: ['createdAt'], filterable: ['actorId', 'entity', 'action', 'from', 'to'] } as const;

/** Read-only: audit rows are written by AuditService, never edited through the API. */
@Controller('admin/audit-logs')
export class AdminAuditLogsController {
  constructor(
    private readonly audit: AuditLogQueryService,
    private readonly pagination: PaginationLimitsService,
  ) {}

  @Get()
  @RequirePermission('audit-logs', 'list')
  async list(@Query() raw: Record<string, unknown>) {
    return this.audit.list(parsePaginationQuery(raw, RULES, await this.pagination.limits()));
  }
}
