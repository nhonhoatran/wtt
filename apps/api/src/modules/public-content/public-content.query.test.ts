import { describe, expect, it, vi } from 'vitest';
import { PublicContentQuery } from './public-content.query.js';

describe('PublicContentQuery snapshot', () => {
  it('article and video lists use one $transaction with page then count', async () => {
    const d = () => ({ findMany: vi.fn(() => 'FIND'), count: vi.fn(() => 'COUNT') });
    const article = d();
    const video = d();
    const $transaction = vi.fn(async () => [[{ id: 'r' }], 7]);
    const spy = vi.spyOn(Promise, 'all');
    const query = new PublicContentQuery({ article, video, $transaction } as never);
    expect(await query.articleList({ page: 3, pageSize: 2, category: 'news' })).toEqual({ rows: [{ id: 'r' }], total: 7 });
    expect(await query.videoList({ page: 1, pageSize: 2 })).toEqual({ rows: [{ id: 'r' }], total: 7 });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect($transaction).toHaveBeenCalledTimes(2);
    expect($transaction).toHaveBeenNthCalledWith(1, ['FIND', 'COUNT'], { isolationLevel: 'RepeatableRead' });
    expect($transaction).toHaveBeenNthCalledWith(2, ['FIND', 'COUNT'], { isolationLevel: 'RepeatableRead' });
    expect(article.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 4, take: 2, orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }], where: expect.objectContaining({ category: 'news', status: 'PUBLISHED' }) }));
  });
});
