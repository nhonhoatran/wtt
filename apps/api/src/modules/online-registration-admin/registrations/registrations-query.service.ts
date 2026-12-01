import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { subEventsWithLockedDraw, type Prisma } from '@kamito/db';
import { normalizePaymentCode, PAYMENT_FILTER_VALUES, type AdminRegistrationCount, type PaginationQueryShape } from '@kamito/shared';
import { z } from 'zod';
import { toPaginatedResult } from '../../../common/pagination/pagination-query.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ADMIN_REGISTRATION_INCLUDE, toAdminRegistrationRow } from './admin-registration-view.js';

const listFilter = z.object({
  eventId: z.uuid().optional(),
  subEventId: z.uuid().optional(),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
  payment: z.enum(PAYMENT_FILTER_VALUES).optional(),
  code: z.string().trim().optional(),
});

export const REGISTRATION_FILTER_KEYS = ['eventId', 'subEventId', 'status', 'payment', 'code'] as const;

/** Validates the `filter[...]` values the admin data provider sends (already whitelisted by the pagination parser). */
export function parseRegistrationFilter(raw: Record<string, string>) {
  const parsed = listFilter.safeParse(raw);
  if (!parsed.success) {
    const fields = Object.fromEntries(parsed.error.issues.map((issue) => [issue.path.join('.'), issue.message]));
    throw new BadRequestException({ code: 'INVALID_QUERY', message: 'Invalid registration filter', fields });
  }
  return parsed.data;
}

/** Mirrors registrationPaymentState: AWAITING is unpaid PENDING, PAID is paid and still alive, REFUND_NEEDED is paid, rejected or cancelled and not yet refunded. */
const PAYMENT_WHERE: Record<(typeof PAYMENT_FILTER_VALUES)[number], Prisma.RegistrationWhereInput> = {
  AWAITING: { status: 'PENDING', feeVnd: { gt: 0 }, paidAt: null },
  PAID: { status: { in: ['PENDING', 'APPROVED'] }, paidAt: { not: null } },
  REFUND_NEEDED: { paidAt: { not: null }, refundedAt: null, status: { in: ['REJECTED', 'CANCELLED'] } },
};

/** Exact match on the unique index; an input that cannot be a code matches nothing (an empty page, not a 400). */
function codeWhere(input: string): Prisma.RegistrationWhereInput {
  const code = normalizePaymentCode(input);
  return code ? { paymentCode: code } : { id: { in: [] } };
}

@Injectable()
export class RegistrationsQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(filter: ReturnType<typeof parseRegistrationFilter>, page: PaginationQueryShape) {
    const where: Prisma.RegistrationWhereInput = {
      ...(filter.status && { status: filter.status }),
      ...(filter.subEventId && { subEventId: filter.subEventId }),
      ...(filter.eventId && { subEvent: { eventId: filter.eventId } }),
      AND: [filter.payment ? PAYMENT_WHERE[filter.payment] : {}, filter.code ? codeWhere(filter.code) : {}],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.registration.findMany({
        where,
        include: ADMIN_REGISTRATION_INCLUDE,
        orderBy: filter.payment === 'AWAITING' ? [{ paymentDueAt: 'asc' }, { id: 'asc' }] : [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (page.page - 1) * page.pageSize,
        take: page.pageSize,
      }),
      this.prisma.registration.count({ where }),
    ]);
    const locked = new Set(await subEventsWithLockedDraw(this.prisma, [...new Set(rows.map((row) => row.subEventId))]));
    const claims = await this.prisma.playerClaim.findMany({
      where: { publicUserId: { in: [...new Set(rows.map((row) => row.registrantId))] }, status: 'APPROVED', playerId: { not: null } },
      select: { publicUserId: true, playerId: true },
    });
    const adminIds = [...new Set(rows.flatMap((row) => [row.paidById, row.refundedById]).filter((id): id is string => id !== null))];
    const admins = await this.prisma.user.findMany({ where: { id: { in: adminIds } }, select: { id: true, name: true } });
    const names = new Map(admins.map((admin) => [admin.id, admin.name]));
    const owns = (userId: string) => claims.flatMap((claim) => (claim.publicUserId === userId && claim.playerId ? [claim.playerId] : []));
    return toPaginatedResult(
      rows.map((row) => toAdminRegistrationRow(row, locked.has(row.subEventId), owns(row.registrantId), names)),
      total,
      page,
    );
  }

  async countsByEvent(eventId: string): Promise<AdminRegistrationCount[]> {
    const event = await this.prisma.event.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!event) throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Event not found' });
    const [subEvents, groups] = await Promise.all([
      this.prisma.subEvent.findMany({ where: { eventId }, select: { id: true }, orderBy: [{ order: 'asc' }, { code: 'asc' }] }),
      this.prisma.registration.groupBy({ by: ['subEventId'], where: { status: 'PENDING', subEvent: { eventId } }, _count: { _all: true } }),
    ]);
    return subEvents.map(({ id }) => ({ subEventId: id, pending: groups.find((group) => group.subEventId === id)?._count._all ?? 0 }));
  }
}
