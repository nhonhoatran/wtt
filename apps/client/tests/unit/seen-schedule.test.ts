import { describe, expect, it } from 'vitest';
import { diffSeen, MAX_SEEN, remember, SEEN_SCHEDULE_KEY, type SeenItem } from '../../src/lib/public-account/seen-schedule';

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};
const item = (over: Partial<SeenItem> = {}): SeenItem => ({ key: 'giai:7', scheduledAt: '2026-12-02T03:40:00.000Z', table: '2', ...over });

describe('seen schedule', () => {
  it('shows no note the first time a match is seen, nor when nothing moved', () => {
    const storage = memory();
    expect(diffSeen(storage, [item()]).size).toBe(0);
    remember(storage, [item()]);
    expect(diffSeen(storage, [item()]).size).toBe(0);
  });

  it('reports a time change with from and to', () => {
    const storage = memory();
    remember(storage, [item()]);
    expect(diffSeen(storage, [item({ scheduledAt: '2026-12-02T04:10:00.000Z' })]).get('giai:7'))
      .toEqual({ timeFrom: '2026-12-02T03:40:00.000Z', timeTo: '2026-12-02T04:10:00.000Z' });
  });

  it('reports a table change, and both together', () => {
    const storage = memory();
    remember(storage, [item()]);
    expect(diffSeen(storage, [item({ table: '5' })]).get('giai:7')).toEqual({ tableFrom: '2', tableTo: '5' });
    expect(diffSeen(storage, [item({ table: '5', scheduledAt: '2026-12-02T05:00:00.000Z' })]).get('giai:7')).toMatchObject({ tableTo: '5', timeTo: '2026-12-02T05:00:00.000Z' });
  });

  it('ignores a match that was unscheduled or had no table before', () => {
    const storage = memory();
    remember(storage, [item({ scheduledAt: null, table: null })]);
    expect(diffSeen(storage, [item()]).size).toBe(0);
  });

  it('gives no notes and does not throw when storage throws or holds junk', () => {
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(diffSeen(broken, [item()]).size).toBe(0);
    expect(() => remember(broken, [item()])).not.toThrow();
    const junk = memory();
    junk.setItem(SEEN_SCHEDULE_KEY, '{"not":"a list"}');
    expect(diffSeen(junk, [item()]).size).toBe(0);
    expect(diffSeen(null, [item()]).size).toBe(0);
  });

  it('keeps the newest 200 matches', () => {
    const storage = memory();
    remember(storage, Array.from({ length: MAX_SEEN + 5 }, (_, i) => item({ key: `e:${i}` })));
    expect(JSON.parse(storage.getItem(SEEN_SCHEDULE_KEY)!)).toHaveLength(MAX_SEEN);
    expect(diffSeen(storage, [item({ key: 'e:0', table: '9' })]).size).toBe(0);
    expect(diffSeen(storage, [item({ key: `e:${MAX_SEEN + 4}`, table: '9' })]).size).toBe(1);
  });
});
