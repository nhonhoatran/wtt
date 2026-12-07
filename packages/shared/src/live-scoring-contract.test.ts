import { describe, expect, it } from 'vitest';
import { LIVE_POINT_BATCH_MAX, livePointsBody } from './live-scoring-contract.js';

const key = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const item = (n: number, extra: object = {}) => ({ clientKey: key(n), expectedSeq: 0, gameNo: 1, action: 'POINT', side: 1, ...extra });

describe('livePointsBody', () => {
  it('accepts POINT, UNDO and SET items', () => {
    const body = { items: [item(1), item(2, { action: 'UNDO', side: undefined }), item(3, { action: 'SET', side: undefined, score1: 5, score2: 3 })] };
    expect(livePointsBody.safeParse(body).success).toBe(true);
  });
  it('POINT needs a side; SET needs both scores', () => {
    expect(livePointsBody.safeParse({ items: [item(1, { side: undefined })] }).success).toBe(false);
    expect(livePointsBody.safeParse({ items: [item(1, { action: 'SET', side: undefined, score1: 5 })] }).success).toBe(false);
  });
  it('rejects bad ranges, non-uuid keys and duplicate keys', () => {
    expect(livePointsBody.safeParse({ items: [item(1, { gameNo: 16 })] }).success).toBe(false);
    expect(livePointsBody.safeParse({ items: [item(1, { gameNo: 0 })] }).success).toBe(false);
    expect(livePointsBody.safeParse({ items: [item(1, { side: 3 })] }).success).toBe(false);
    expect(livePointsBody.safeParse({ items: [item(1, { action: 'SET', side: undefined, score1: 100, score2: 0 })] }).success).toBe(false);
    expect(livePointsBody.safeParse({ items: [item(1, { clientKey: 'abc' })] }).success).toBe(false);
    expect(livePointsBody.safeParse({ items: [item(1), item(1)] }).success).toBe(false);
  });
  it('caps the batch at 1..50', () => {
    expect(livePointsBody.safeParse({ items: [] }).success).toBe(false);
    const many = Array.from({ length: LIVE_POINT_BATCH_MAX + 1 }, (_, i) => item(i + 1));
    expect(livePointsBody.safeParse({ items: many }).success).toBe(false);
    expect(livePointsBody.safeParse({ items: many.slice(0, LIVE_POINT_BATCH_MAX) }).success).toBe(true);
  });
});
