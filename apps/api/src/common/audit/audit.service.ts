import { Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '@kamito/db';
import { PrismaService } from '../../modules/prisma/prisma.service.js';
import { maskPii } from './mask-pii.js';
import { getRequestContext } from './request-context.js';

export const SYSTEM_ACTOR_ID = 'system';

export interface AuditEntry {
  action: string;
  entity: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  /** Omit for system jobs/CLI; then the actor is "system". */
  actorUserId?: string;
  /** Visitor account acting; recorded as actorType PUBLIC_USER and wins over the request-context admin user. */
  actorPublicUserId?: string;
}

type AuditWriter = Pick<Prisma.TransactionClient, 'auditLog'>;

const toJson = (value: unknown) =>
  value === undefined ? undefined : (maskPii(value) as Prisma.InputJsonValue);

function toRow(entry: AuditEntry): Prisma.AuditLogCreateManyInput {
  const context = getRequestContext();
  const userId = entry.actorUserId ?? context?.userId;
  const actor = entry.actorPublicUserId
    ? { actorType: AuditActorType.PUBLIC_USER, actorId: entry.actorPublicUserId }
    : { actorType: userId ? AuditActorType.USER : AuditActorType.SYSTEM, actorId: userId ?? SYSTEM_ACTOR_ID };
  return {
    ...actor,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId,
    before: toJson(entry.before),
    after: toJson(entry.after),
    reason: entry.reason,
    ip: context?.ip,
    userAgent: context?.userAgent,
    sessionId: context?.sessionId,
    requestId: context?.requestId,
  };
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** Pass a transaction client to keep the audit row atomic with the change. */
  async record(entry: AuditEntry, tx: AuditWriter = this.prisma): Promise<void> {
    await tx.auditLog.create({ data: toRow(entry) });
  }

  /** One INSERT for all entries (same actor/masking rules as `record`); an empty list writes nothing. */
  async recordMany(entries: AuditEntry[], tx: AuditWriter = this.prisma): Promise<void> {
    if (entries.length === 0) return;
    await tx.auditLog.createMany({ data: entries.map(toRow) });
  }
}
