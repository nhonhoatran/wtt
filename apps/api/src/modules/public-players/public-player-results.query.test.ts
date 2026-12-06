import { describe, expect, it, vi } from 'vitest';
import { PublicPlayerResultsQuery } from './public-player-results.query.js';

describe('PublicPlayerResultsQuery snapshot', () => {
  it('reads page and total in one REPEATABLE READ transaction after one entry-id query', async () => {
    const entry = { findMany: vi.fn(async () => [{ id: 'e1' }]) };
    const match = { findMany: vi.fn(() => 'FIND'), count: vi.fn(() => 'COUNT') };
    const $transaction = vi.fn(async () => [[], 0]);
    const prisma = { player: { findFirst: vi.fn(async () => ({ id: '3faeafee-c3bc-44ce-958b-70927db52d17' })) }, entry, match, $transaction };
    const query = new PublicPlayerResultsQuery(prisma as never, { get: vi.fn(async () => 5) } as never);
    await query.results('p-3faeafee-c3bc-44ce-958b-70927db52d17', '1');
    expect(entry.findMany).toHaveBeenCalledTimes(1);
    expect($transaction).toHaveBeenCalledTimes(1);
    expect($transaction).toHaveBeenCalledWith(['FIND', 'COUNT'], { isolationLevel: 'RepeatableRead' });
  });
});
