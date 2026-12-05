import { describe, expect, it, vi } from 'vitest';
import type { PaginationQueryShape } from '@kamito/shared';
import { AuditLogQueryService } from './audit-log-query.service.js';

const base = { page: 1, pageSize: 10, filter: {} } as PaginationQueryShape;

function stub() {
  const auditLog = { findMany: vi.fn(() => 'FIND'), count: vi.fn(() => 'COUNT') };
  const user = { findMany: vi.fn(async () => [{ id: 'u1', name: 'Ann' }]) };
  const $transaction = vi.fn(async () => [[{ id: 'r1', actorId: 'u1' }, { id: 'r2', actorId: 'gone' }], 2]);
  return { prisma: { auditLog, user, $transaction } as never, auditLog, $transaction };
}

describe('AuditLogQueryService', () => {
  it('lists and counts in one transaction, then attaches actor names', async () => {
    const { prisma, auditLog, $transaction } = stub();
    const spy = vi.spyOn(Promise, 'all');
    const result = await new AuditLogQueryService(prisma).list({ ...base, filter: { entity: 'E', action: 'a.', actorId: 'u1' } });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect($transaction).toHaveBeenCalledWith(['FIND', 'COUNT'], { isolationLevel: 'RepeatableRead' });
    expect(auditLog.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { actorId: 'u1', entity: 'E', action: { startsWith: 'a.' } }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] }));
    expect(result.data.map((r) => r.actorName)).toEqual(['Ann', null]);
    expect(result).toMatchObject({ total: 2, page: 1, pageSize: 10 });
  });

  it.each(['from', 'to'])('rejects an invalid %s date with INVALID_QUERY', async (field) => {
    const { prisma } = stub();
    await expect(new AuditLogQueryService(prisma).list({ ...base, filter: { [field]: 'nope' } })).rejects.toMatchObject({ response: { code: 'INVALID_QUERY' } });
  });
});
