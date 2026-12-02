import { describe, expect, it } from 'vitest';
import { planAutoSchedule } from './auto-schedule-engine.js';
import type { AutoMatch, AutoSession } from './auto-schedule-types.js';

const MINUTE = 60_000;
const player = (id: string) => ({ id, name: id });
const side = (...ids: string[]) => ({ players: ids.map(player), feederNo: null });
const winnerOf = (no: number) => ({ players: [], feederNo: no, takes: 'WINNER' as const });
const loserOf = (no: number) => ({ players: [], feederNo: no, takes: 'LOSER' as const });
// Appends are gapless, so the session opens exactly when the semifinals (played earlier, 0-30) plus 20 min rest are over.
const session = (start = 50, tableCount = 1): AutoSession => ({
  id: 's1', code: 's1', start: start * MINUTE, end: 600 * MINUTE,
  tables: Array.from({ length: tableCount }, (_, i) => ({ id: `t${i + 1}`, code: `t${i + 1}`, order: i })),
});
const match = (no: number, patch: Partial<AutoMatch> = {}): AutoMatch => ({
  id: `m${no}`, matchNo: no, round: 1, status: 'SCHEDULED', resultType: null, isVoided: false, published: true,
  winnerSide: null, nextMatchId: null, sessionId: null, tableId: null, orderInSession: null, scheduledAt: null, startedAt: null, officialAt: null,
  durationMinutes: 30, sides: [side(`p${no}a`), side(`p${no}b`)], ...patch,
});
const plan = (matches: AutoMatch[], s = session()) => planAutoSchedule(matches, [s], 20, 500);
const startOf = (result: ReturnType<typeof plan>, no: number) => Date.parse(result.assignments.find((a) => a.matchNo === no)!.scheduledAt);
const assigned = (matches: AutoMatch[]) => plan(matches).assignments.map((a) => a.matchNo);

// 8-draw tail: semifinals 5 and 6 (round 3), final 7 (round 4), third-place 8 (stored round 5, sorted at 3.5).
const tail = (semi: Partial<AutoMatch>[] = [{}, {}], extra: AutoMatch[] = []) => [
  match(5, { round: 3, sessionId: 'x', tableId: 'tx', scheduledAt: 0, nextMatchId: 'm7', loserNextMatchId: 'm8', sides: [side('a1', 'a2'), side('b1', 'b2')], ...semi[0] }),
  match(6, { round: 3, sessionId: 'x', tableId: 'ty', scheduledAt: 0, nextMatchId: 'm7', loserNextMatchId: 'm8', sides: [side('c1', 'c2'), side('d1', 'd2')], ...semi[1] }),
  match(7, { round: 4, sides: [winnerOf(5), winnerOf(6)] }),
  match(8, { round: 3.5, sides: [loserOf(5), loserOf(6)] }),
  ...extra,
];
const busy = (player: string) => match(9, { sessionId: 'o', tableId: 'to', scheduledAt: 60 * MINUTE, sides: [side(player), side('z')] });

describe('third-place match in the automatic schedule', () => {
  it('assigns the third-place match after both semifinals plus rest, ahead of the final', () => {
    const result = plan(tail());
    expect(startOf(result, 8)).toBe(50 * MINUTE);
    expect(result.assignments[0]?.matchNo).toBe(8);
  });

  it('keeps the third-place match out while any possible semifinal player is busy', () => {
    expect(assigned(tail([{}, {}], [busy('a1')]))).not.toContain(8);
  });

  it('reserves only the two losers once the semifinals are official', () => {
    // Semifinal 5 won by side 1 (a1, a2), semifinal 6 won by side 2 (d1, d2): the losers are b1, b2, c1, c2.
    const official = [
      { status: 'OFFICIAL', winnerSide: 1, officialAt: 30 * MINUTE },
      { status: 'OFFICIAL', winnerSide: 2, officialAt: 30 * MINUTE },
    ];
    expect(assigned(tail(official, [busy('a1')]))).toContain(8);
    expect(assigned(tail(official, [busy('b1')]))).not.toContain(8);
  });

  it('skips the third-place match when the session opens before the semifinals end plus rest', () => {
    const result = plan(tail(), session(40));
    expect(result.assignments.map((a) => a.matchNo)).not.toContain(8);
    expect(result.skipped.find((s) => s.matchNo === 8)?.reason).toBe('NO_COMPATIBLE_SLOT');
  });

  describe('final after the third-place match (2 tables, semifinals official)', () => {
    const official = [
      { status: 'OFFICIAL', winnerSide: 1, officialAt: 30 * MINUTE },
      { status: 'OFFICIAL', winnerSide: 2, officialAt: 30 * MINUTE },
    ];

    it('starts the final no earlier than the third-place end', () => {
      const result = plan(tail(official), session(50, 2));
      expect(startOf(result, 8)).toBe(50 * MINUTE);
      expect(startOf(result, 7)).toBeGreaterThanOrEqual(startOf(result, 8) + 30 * MINUTE);
    });

    it('is not blocked by a third-place match that cannot be resolved', () => {
      const unresolved = { players: [], feederNo: null };
      const matches = tail(official).map((m) => (m.matchNo === 8 ? { ...m, sides: [unresolved, unresolved] as AutoMatch['sides'] } : m));
      const result = plan(matches, session(50, 2));
      expect(startOf(result, 7)).toBe(50 * MINUTE);
      expect(result.assignments.map((a) => a.matchNo)).not.toContain(8);
    });
  });
});
