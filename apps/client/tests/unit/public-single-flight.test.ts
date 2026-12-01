import { beforeEach, describe, expect, it } from 'vitest';
import { MICRO_CACHE_MAX_KEYS, microCache, resetSingleFlight, singleFlight } from '../../src/lib/public-single-flight';

const gate = () => {
  let release!: (value: string) => void;
  let fail!: (reason: Error) => void;
  const promise = new Promise<string>((resolve, reject) => { release = resolve; fail = reject; });
  return { promise, release, fail };
};

beforeEach(resetSingleFlight);

describe('singleFlight', () => {
  it('runs one upstream call for ten concurrent callers of the same key', async () => {
    const g = gate();
    let calls = 0;
    const run = () => { calls++; return g.promise; };
    const callers = Array.from({ length: 10 }, () => singleFlight('k', run));
    g.release('answer');
    expect(await Promise.all(callers)).toEqual(Array(10).fill('answer'));
    expect(calls).toBe(1);
  });

  it('keeps different keys apart and runs again once the flight has settled', async () => {
    let calls = 0;
    const run = async () => ++calls;
    expect(await Promise.all([singleFlight('a', run), singleFlight('b', run)])).toEqual([1, 2]);
    expect(await singleFlight('a', run)).toBe(3);
  });

  it('shares a rejection with the waiting callers and does not cache it', async () => {
    const g = gate();
    let calls = 0;
    const run = () => { calls++; return calls === 1 ? g.promise : Promise.resolve('recovered'); };
    const waiting = [singleFlight('k', run), singleFlight('k', run)];
    g.fail(new Error('upstream down'));
    for (const result of await Promise.allSettled(waiting)) expect(result).toMatchObject({ status: 'rejected', reason: { message: 'upstream down' } });
    expect(await singleFlight('k', run)).toBe('recovered');
    expect(calls).toBe(2);
  });

  it('turns a synchronous throw into a rejection that is also cleaned up', async () => {
    await expect(singleFlight('k', () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(await singleFlight('k', async () => 'ok')).toBe('ok');
  });
});

describe('microCache', () => {
  it('serves repeats inside the ttl and calls again after it expires', async () => {
    let clock = 1_000;
    let calls = 0;
    const run = async () => ++calls;
    const read = () => microCache('k', 2_000, run, () => clock);
    expect(await read()).toBe(1);
    clock += 1_999;
    expect(await read()).toBe(1);
    clock += 2;
    expect(await read()).toBe(2);
  });

  it('never keeps a failure', async () => {
    let calls = 0;
    const run = async () => { if (++calls === 1) throw new Error('down'); return 'up'; };
    await expect(microCache('k', 2_000, run)).rejects.toThrow('down');
    expect(await microCache('k', 2_000, run)).toBe('up');
  });

  it('holds at most the bound of keys, dropping the oldest', async () => {
    let calls = 0;
    const run = async () => ++calls;
    for (let i = 0; i <= MICRO_CACHE_MAX_KEYS; i++) await microCache(`k${i}`, 60_000, run);
    expect(calls).toBe(MICRO_CACHE_MAX_KEYS + 1);
    await microCache(`k${MICRO_CACHE_MAX_KEYS}`, 60_000, run);
    expect(calls).toBe(MICRO_CACHE_MAX_KEYS + 1);
    await microCache('k0', 60_000, run);
    expect(calls).toBe(MICRO_CACHE_MAX_KEYS + 2);
  });
});

describe('microCache memory', () => {
  it('drops expired entries when a new key is stored', async () => {
    let clock = 0;
    const run = async () => 'v';
    for (let i = 0; i < 100; i++) await microCache(`old${i}`, 1_000, run, () => clock);
    clock = 5_000;
    await microCache('fresh', 1_000, run, () => clock);
    let calls = 0;
    // Entries that expired must be gone, not merely ignored: a read of one of them runs again.
    await microCache('old0', 1_000, async () => ++calls, () => clock);
    expect(calls).toBe(1);
  });
});
