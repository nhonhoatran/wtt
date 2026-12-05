import { Injectable } from '@nestjs/common';
import { Prisma } from '@kamito/db';
import { PrismaService } from '../prisma/prisma.service.js';
import { publicScope } from '../public-scope/public-scope.js';

export const articleEvents = { select: { event: { select: { slug: true } } }, where: { event: publicScope.events } } as const;
export const videoEvent = { select: { slug: true, publishStatus: true, isCancelled: true } } as const;
const published = () => ({ status: 'PUBLISHED' as const, publishedAt: { not: null, lte: new Date() } });

/** One snapshot for page and count: READ COMMITTED would take a new snapshot per statement. */
const REPEATABLE_READ = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead } as const;

/** Public article/video lists (page + count in one transaction) and single-slug reads. */
@Injectable()
export class PublicContentQuery {
  constructor(private readonly prisma: PrismaService) {}

  async articleList(opts: { category?: string; event?: string; page: number; pageSize: number }) {
    const where = {
      ...published(),
      ...(opts.category ? { category: opts.category } : {}),
      ...(opts.event ? { events: { some: { event: publicScope.event(opts.event) } } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.article.findMany({ where, orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }], skip: (opts.page - 1) * opts.pageSize, take: opts.pageSize, include: { events: articleEvents, coverMedia: true } }),
      this.prisma.article.count({ where }),
    ], REPEATABLE_READ);
    return { rows, total };
  }

  async videoList(opts: { page: number; pageSize: number }) {
    const where = published();
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.video.findMany({ where, orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }], skip: (opts.page - 1) * opts.pageSize, take: opts.pageSize, include: { event: videoEvent } }),
      this.prisma.video.count({ where }),
    ], REPEATABLE_READ);
    return { rows, total };
  }

  async articleBySlug(slug: string) {
    return await this.prisma.article.findFirst({ where: { slug, ...published() }, include: { events: articleEvents, coverMedia: true } });
  }

  async videoBySlug(slug: string) {
    return await this.prisma.video.findFirst({ where: { slug, ...published() }, include: { event: videoEvent } });
  }

  async pageBySlug(slug: string) {
    return await this.prisma.staticPage.findFirst({ where: { slug, status: 'PUBLISHED' } });
  }
}
