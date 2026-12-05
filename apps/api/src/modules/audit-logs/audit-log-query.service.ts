import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@kamito/db';
import type { PaginationQueryShape } from '@kamito/shared';
import { toPaginatedResult } from '../../common/pagination/pagination-query.js';
import { PrismaService } from '../prisma/prisma.service.js';

function parseDate(value: string | undefined, field: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new BadRequestException({ code: 'INVALID_QUERY', message: `Invalid ${field}` });
  return date;
}

export function buildAuditWhere({ filter }: PaginationQueryShape): Prisma.AuditLogWhereInput {
  const from = parseDate(filter.from, 'from');
  const to = parseDate(filter.to, 'to');
  return {
    ...(filter.actorId && { actorId: filter.actorId }),
    ...(filter.entity && { entity: filter.entity }),
    ...(filter.action && { action: { startsWith: filter.action } }),
    ...((from || to) && { createdAt: { ...(from && { gte: from }), ...(to && { lte: to }) } }),
  };
}

/** One snapshot for page and count: READ COMMITTED would take a new snapshot per statement. */
const REPEATABLE_READ = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead } as const;

/** Audit list: page + count in one transaction, then actor names for the page rows. */
@Injectable()
export class AuditLogQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: PaginationQueryShape) {
    const where = buildAuditWhere(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: query.sort?.direction ?? 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ], REPEATABLE_READ);
    const actorIds = [...new Set(rows.map((row) => row.actorId))];
    const actors = await this.prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } });
    const names = new Map(actors.map((actor) => [actor.id, actor.name]));
    return toPaginatedResult(rows.map((row) => ({ ...row, actorName: names.get(row.actorId) ?? null })), total, query);
  }
}
