import { describe, expect, it } from 'vitest';
import type { StaffMatchDetail } from './contracts';
import { confirmationBody, editGameDraft, gameReviewKey, gameServerKey, makeGameDraft, parseGameRows,
  syncGameDraft, validProgress } from './game-state';

const match = (extra: Partial<StaffMatchDetail> = {}): StaffMatchDetail => ({
  id: 'match-1', matchNo: 1, eventId: 'event-1', subEventName: 'Singles', status: 'LIVE', isTie: false,
  ready: true, canEnter: true, version: 3,
  side1: { id: 'entry-a', displayName: 'A' }, side2: { id: 'entry-b', displayName: 'B' },
  games1: null, games2: null, tableName: '1', scheduledAt: null, finishedAt: null, resultType: null,
  games: [{ number: 1, score1: 11, score2: 6 }], format: { name: 'Best of 3', bestOf: 3, pointsPerGame: 11, winBy: 2 },
  ...extra,
});
const win = [{ score1: 11, score2: 6 }, { score1: 11, score2: 8 }];

describe('GAME draft lifecycle', () => {
  it('keeps local edits and their original version when polling observes different server scores', () => {
    const before = match();
    const draft = editGameDraft(makeGameDraft(before), [{ score1: '11', score2: '9' }]);
    const poll = match({ version: 4, games: [{ number: 1, score1: 8, score2: 11 }] });
    expect(syncGameDraft(draft, poll)).toBe(draft);
    expect(draft).toMatchObject({ version: 3, rows: [{ score1: '11', score2: '9' }], dirty: true });
    expect(draft.serverKey).not.toBe(gameServerKey(poll));
  });
  it('accepts a clean newer poll but does not regress an acknowledged save to a stale parent version', () => {
    const saved = match({ version: 4, games: [{ number: 1, score1: 11, score2: 9 }] });
    const draft = makeGameDraft(saved);
    expect(syncGameDraft(draft, match())).toBe(draft);
    const fresh = match({ version: 5, status: 'OFFICIAL', games: [{ number: 1, score1: 11, score2: 9 }] });
    expect(syncGameDraft(draft, fresh)).toEqual(makeGameDraft(fresh));
  });
  it('requires explicit reload after an uncertain mutation even when a poll returns matching data', () => {
    const uncertain = { ...makeGameDraft(match()), needsReload: true };
    expect(syncGameDraft(uncertain, match({ version: 4 }))).toBe(uncertain);
    expect(makeGameDraft(match({ version: 4 }))).toMatchObject({ dirty: false, needsReload: false, version: 4 });
  });
  it('returns to clean only when a row is restored exactly to the saved baseline', () => {
    const initial = makeGameDraft(match());
    const edited = editGameDraft(initial, [{ score1: '11', score2: '' }]);
    expect(edited.dirty).toBe(true);
    expect(editGameDraft(edited, initial.baseline).dirty).toBe(false);
  });
  it('preserves empty or malformed input as an invalid draft rather than coercing it into scores', () => {
    for (const text of ['', ' ', '-1', '1.5', 'Infinity', '1e2', '1000']) {
      expect(parseGameRows([{ score1: text, score2: '0' }])).toBeNull();
    }
    expect(parseGameRows([{ score1: '11', score2: '09' }])).toEqual([{ score1: 11, score2: 9 }]);
  });
  it('uses shared rules: a partial last game is valid, while an unfinished earlier game or overrun is rejected', () => {
    expect(validProgress([{ score1: '11', score2: '8' }, { score1: '5', score2: '6' }], match())).not.toBeNull();
    expect(validProgress([{ score1: '5', score2: '6' }, { score1: '11', score2: '8' }], match())).toBeNull();
    expect(validProgress([{ score1: '12', score2: '0' }], match())).toBeNull();
  });
});

describe('result review uses a visible, stable server snapshot', () => {
  it('ignores game metadata/property ordering but detects changed sides, scores, status and access', () => {
    const before = match();
    expect(gameReviewKey(before, before.games)).toBe(gameReviewKey(before, [{ score2: 6, score1: 11 }]));
    const reordered = { ...before, format: { winBy: 2, pointsPerGame: 11, bestOf: 3, name: 'Best of 3' } };
    expect(gameServerKey(reordered)).toBe(gameServerKey(before));
    for (const change of [
      { side1: { id: 'new-side', displayName: 'C' } }, { canEnter: false }, { ready: false },
      { status: 'OFFICIAL' as const }, { finishedAt: '2026-12-11T10:00:00Z' },
    ]) expect(gameServerKey(match(change))).not.toBe(gameServerKey(before));
  });
  it('requires play to be marked finished before a valid normal result can be confirmed', () => {
    expect(confirmationBody(match(), win, 'NORMAL', null)).toBeNull();
    expect(confirmationBody(match({ finishedAt: '2026-12-11T10:00:00Z' }), win, 'NORMAL', null))
      .toEqual({ expectedVersion: 3, games: win, resultType: 'NORMAL', winnerSide: 1 });
  });
  it('rejects normal confirmation with incomplete games and validates retirement with its partial last game', () => {
    const finished = match({ finishedAt: '2026-12-11T10:00:00Z' });
    const partial = [{ score1: 4, score2: 5 }];
    expect(confirmationBody(finished, partial, 'NORMAL', null)).toBeNull();
    expect(confirmationBody(finished, partial, 'RETIRED', null)).toBeNull();
    expect(confirmationBody(finished, partial, 'RETIRED', 2))
      .toMatchObject({ resultType: 'RETIRED', winnerSide: 2, games: partial });
    expect(confirmationBody(finished, [{ score1: 0, score2: 0 }], 'RETIRED', 2)).toBeNull();
    expect(confirmationBody(finished, win, 'RETIRED', 2)).toBeNull();
  });
  it('never builds confirm payloads for unavailable, not-ready, tie or official matches', () => {
    for (const extra of [{ canEnter: false }, { ready: false }, { isTie: true },
      { status: 'OFFICIAL' as const }, { status: 'SCHEDULED' as const }, { format: null }]) {
      expect(confirmationBody(match({ finishedAt: '2026-12-11T10:00:00Z', ...extra }), win, 'NORMAL', null)).toBeNull();
    }
  });
});
