import { Injectable } from '@nestjs/common';
import { Prisma } from '@kamito/db';
import type { PaginationQueryShape } from '@kamito/shared';
import { toPaginatedResult } from '../../common/pagination/pagination-query.js';
import { PrismaService } from '../prisma/prisma.service.js';

const contains = (value: string) => ({ contains: value, mode: 'insensitive' as const });
const contactSelect = { id: true, name: true, email: true, phone: true, organization: true, message: true, status: true, createdAt: true } as const;
const articleInclude = { events: { include: { event: { select: { id: true, name: true, slug: true } } } } } as const;

/** Sort by the requested field, then `id` so rows with equal values keep a stable order across pages. */
const sortBy = (q: PaginationQueryShape, fallback: { field: string; direction: 'asc' | 'desc' }) => {
  const sort = q.sort ?? fallback;
  return [{ [sort.field]: sort.direction }, { id: 'asc' as const }];
};
const pageArgs = (q: PaginationQueryShape) => ({ skip: (q.page - 1) * q.pageSize, take: q.pageSize });

/** One snapshot for page and count: READ COMMITTED would take a new snapshot per statement. */
const REPEATABLE_READ = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead } as const;

/** Admin content lists and single reads. Each list runs page + count in one transaction (same snapshot). */
@Injectable()
export class ContentQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async articles(q: PaginationQueryShape) {
    const where = { ...(q.filter.status ? { status: q.filter.status as never } : {}), ...(q.filter.category ? { category: q.filter.category } : {}), ...(q.filter.eventId ? { events: { some: { eventId: q.filter.eventId } } } : {}), ...(q.q ? { OR: [{ title: contains(q.q) }, { summary: contains(q.q) }] } : {}) };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.article.findMany({ where, orderBy: sortBy(q, { field: 'createdAt', direction: 'desc' }), ...pageArgs(q), include: articleInclude }),
      this.prisma.article.count({ where }),
    ], REPEATABLE_READ);
    return toPaginatedResult(data, total, q);
  }

  async videos(q: PaginationQueryShape) {
    const where = { ...(q.filter.status ? { status: q.filter.status as never } : {}), ...(q.filter.eventId ? { eventId: q.filter.eventId } : {}), ...(q.q ? { title: contains(q.q) } : {}) };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.video.findMany({ where, orderBy: sortBy(q, { field: 'createdAt', direction: 'desc' }), ...pageArgs(q) }),
      this.prisma.video.count({ where }),
    ], REPEATABLE_READ);
    return toPaginatedResult(data, total, q);
  }

  async sponsors(q: PaginationQueryShape) {
    const where = { ...(q.filter.eventId ? { eventId: q.filter.eventId } : {}), ...(q.filter.isActive ? { isActive: q.filter.isActive === 'true' } : {}), ...(q.q ? { name: contains(q.q) } : {}) };
    const orderBy = q.sort ? [{ [q.sort.field]: q.sort.direction }, ...(q.sort.field === 'order' ? [{ name: 'asc' as const }] : []), { id: 'asc' as const }] : [{ order: 'asc' as const }, { name: 'asc' as const }, { id: 'asc' as const }];
    const [data, total] = await this.prisma.$transaction([
      this.prisma.sponsor.findMany({ where, orderBy, ...pageArgs(q) }),
      this.prisma.sponsor.count({ where }),
    ], REPEATABLE_READ);
    return toPaginatedResult(data, total, q);
  }

  async pages(q: PaginationQueryShape) {
    const where = { ...(q.filter.status ? { status: q.filter.status as never } : {}), ...(q.q ? { title: contains(q.q) } : {}) };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.staticPage.findMany({ where, orderBy: sortBy(q, { field: 'updatedAt', direction: 'desc' }), ...pageArgs(q) }),
      this.prisma.staticPage.count({ where }),
    ], REPEATABLE_READ);
    return toPaginatedResult(data, total, q);
  }

  async contacts(q: PaginationQueryShape) {
    const where = { ...(q.filter.status ? { status: q.filter.status as never } : {}), ...(q.q ? { OR: [{ name: contains(q.q) }, { email: contains(q.q) }, { organization: contains(q.q) }] } : {}) };
    // The list ignores the sort query and always shows newest first (unchanged).
    const [data, total, newCount] = await this.prisma.$transaction([
      this.prisma.contactMessage.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...pageArgs(q), select: contactSelect }),
      this.prisma.contactMessage.count({ where }),
      this.prisma.contactMessage.count({ where: { status: 'NEW' } }),
    ], REPEATABLE_READ);
    return { ...toPaginatedResult(data, total, q), newCount };
  }

  async article(id: string) { return { data: await this.prisma.article.findUniqueOrThrow({ where: { id }, include: { events: { select: { eventId: true } } } }) }; }
  async video(id: string) { return { data: await this.prisma.video.findUniqueOrThrow({ where: { id } }) }; }
  async sponsor(id: string) { return { data: await this.prisma.sponsor.findUniqueOrThrow({ where: { id } }) }; }
  async page(id: string) { return { data: await this.prisma.staticPage.findUniqueOrThrow({ where: { id } }) }; }
  async contact(id: string) { return { data: await this.prisma.contactMessage.findUniqueOrThrow({ where: { id }, select: contactSelect }) }; }
}
