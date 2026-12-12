import { describe, expect, it } from 'vitest';
import { emptyRecord, loadRecord, queueKey } from './storage';
import { MemoryStorage, point, state } from './test-support';

describe('scoped durable point records', () => {
  const scope = { origin: 'https://dev.vttf.test', userId: 'user', matchId: 'match' };
  it('isolates origin/account/match and canonicalises origin', () => {
    const key = queueKey(scope);
    expect(queueKey({ ...scope, origin: 'https://dev.vttf.test/' })).toBe(key);
    expect(queueKey({ ...scope, origin: 'https://other.test' })).not.toBe(key);
    expect(queueKey({ ...scope, userId: 'other' })).not.toBe(key);
    expect(queueKey({ ...scope, matchId: 'other' })).not.toBe(key);
  });
  it('restores original keys/sequences and never expires unsent points', async () => {
    const storage = new MemoryStorage();
    const record = { ...emptyRecord(), items: [point()], base: state(), pause: 'conflict' as const };
    await storage.setItem(queueKey(scope), JSON.stringify(record));
    expect(await loadRecord(storage, queueKey(scope))).toEqual(record);
  });
  it.each(['not json', '{}', JSON.stringify({ ...emptyRecord(), items: [point(0), { ...point(), expectedSeq: -1 }] })])(
    'preserves a malformed record for explicit recovery/discard', async (raw) => {
      const storage = new MemoryStorage();
      await storage.setItem(queueKey(scope), raw);
      await expect(loadRecord(storage, queueKey(scope))).rejects.toThrow();
      expect(await storage.getItem(queueKey(scope))).toBe(raw);
    },
  );
});
