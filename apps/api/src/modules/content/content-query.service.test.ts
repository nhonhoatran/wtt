import { describe, expect, it, vi } from 'vitest';
import type { PaginationQueryShape } from '@kamito/shared';
import { ContentQueryService } from './content-query.service.js';

const query: PaginationQueryShape = { page: 2, pageSize: 5, filter: {}, q: 'x' } as PaginationQueryShape;
const delegate = () => ({ findMany: vi.fn(() => 'FIND'), count: vi.fn(() => 'COUNT') });

function stub(rows: unknown[], total: number, extra: unknown[] = []) {
  const models = { article: delegate(), video: delegate(), sponsor: delegate(), staticPage: delegate(), contactMessage: delegate() };
  const $transaction = vi.fn(async (ops: unknown[], _options?: unknown) => [rows, total, ...extra].slice(0, ops.length));
  return { prisma: { ...models, $transaction } as never, models, $transaction };
}

describe('ContentQueryService snapshot', () => {
  it.each([
    ['articles', 'article'],
    ['videos', 'video'],
    ['sponsors', 'sponsor'],
    ['pages', 'staticPage'],
    ['contacts', 'contactMessage'],
  ] as const)('%s: page and count share one $transaction and sort ends with id', async (method, model) => {
    const { prisma, models, $transaction } = stub([{ id: 'a' }], 11, [3]);
    const spy = vi.spyOn(Promise, 'all');
    const result = await new ContentQueryService(prisma)[method](query);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect($transaction).toHaveBeenCalledTimes(1);
    expect($transaction.mock.calls[0]![0].slice(0, 2)).toEqual(['FIND', 'COUNT']);
    expect($transaction.mock.calls[0]![1]).toEqual({ isolationLevel: 'RepeatableRead' });
    const args = (models[model].findMany.mock.calls[0] as unknown[])[0] as { orderBy: Array<Record<string, string>>; skip: number; take: number };
    expect(args.orderBy.at(-1)).toEqual({ id: 'asc' });
    expect(args).toMatchObject({ skip: 5, take: 5 });
    expect(result).toMatchObject({ data: [{ id: 'a' }], total: 11, page: 2, pageSize: 5 });
    if (method === 'contacts') expect(result).toMatchObject({ newCount: 3 });
  });

  it('keeps the requested primary order and the default sorts', async () => {
    const { prisma, models } = stub([], 0);
    const service = new ContentQueryService(prisma);
    await service.articles({ ...query, sort: { field: 'title', direction: 'asc' } });
    await service.articles(query);
    await service.pages(query);
    const orders = (m: { findMany: { mock: { calls: unknown[][] } } }) => m.findMany.mock.calls.map((c) => (c[0] as { orderBy: unknown }).orderBy);
    expect(orders(models.article)).toEqual([[{ title: 'asc' }, { id: 'asc' }], [{ createdAt: 'desc' }, { id: 'asc' }]]);
    expect(orders(models.staticPage)).toEqual([[{ updatedAt: 'desc' }, { id: 'asc' }]]);
  });
});
