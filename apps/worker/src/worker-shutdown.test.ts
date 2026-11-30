import { describe, expect, it, vi } from 'vitest';
import { stopAll } from './worker-shutdown.js';

describe('stopAll', () => {
  it('runs every stop even when one fails and reports it', async () => {
    const stopped: string[] = [];
    const report = await stopAll(
      [
        { name: 'a', stop: async () => void stopped.push('a') },
        { name: 'b', stop: () => Promise.reject(new Error('boom')) },
        { name: 'c', stop: async () => void stopped.push('c') },
      ],
      1_000,
    );
    expect(stopped.sort()).toEqual(['a', 'c']);
    expect(report.stopped.sort()).toEqual(['a', 'c']);
    expect(report.failed.map((entry) => entry.name)).toEqual(['b']);
    expect(report.pending).toEqual([]);
  });

  it('returns by the deadline and names a stop that hangs, while the others still finish', async () => {
    vi.useFakeTimers();
    try {
      let finishedLate = false;
      const promise = stopAll(
        [
          { name: 'fast', stop: async () => undefined },
          { name: 'hangs', stop: () => new Promise<void>(() => undefined) },
          { name: 'slow', stop: () => new Promise<void>((resolve) => setTimeout(() => ((finishedLate = true), resolve()), 50)) },
        ],
        200,
      );
      await vi.advanceTimersByTimeAsync(200);
      const report = await promise;
      expect(report.pending).toEqual(['hangs']);
      expect(report.stopped.sort()).toEqual(['fast', 'slow']);
      expect(finishedLate).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not wait for the deadline when everything stops', async () => {
    const started = Date.now();
    await stopAll([{ name: 'a', stop: async () => undefined }], 60_000);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});
