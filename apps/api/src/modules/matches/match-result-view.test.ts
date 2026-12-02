import { describe, expect, it } from 'vitest';
import { MATCH_RESULT_INCLUDE, toMatchResultItem, type MatchResultRow } from './match-result-view.js';

/** Only the fields toMatchResultItem reads; the rest of the Prisma row is irrelevant here. */
function row(code: string, number: number): MatchResultRow {
  return {
    id: 'm1', matchNo: 7, eventId: 'e1', subEventId: 's1', status: 'SCHEDULED', resultType: null, winnerSide: null,
    games1: 0, games2: 0, side1EntryId: null, side2EntryId: null, isVoided: false, version: 1, sessionId: null,
    tableId: null, orderInSession: null, scheduledAt: null, scheduleVersion: 1,
    round: { code, number, matchFormat: null },
    draw: { kind: 'QUALIFYING', status: 'PUBLISHED', matchFormat: null },
    subEvent: { code: 'MS', name: null, matchFormat: null, discipline: { id: 'd', code: 'MS', name: 'MS', colorHex: null } },
    group: null, session: null, table: null, side1Entry: null, side2Entry: null,
  } as unknown as MatchResultRow; // test double: the row type is the full Prisma payload
}

describe('toMatchResultItem', () => {
  it('carries the round number so clients print the same qualifying ordinal', () => {
    const item = toMatchResultItem(row('QF-3', 1), { umpire: null, canEnter: false });
    expect(item.roundCode).toBe('QF-3');
    expect(item.roundNumber).toBe(1);
  });

  it('selects the round number from the database', () => {
    expect(MATCH_RESULT_INCLUDE.round.select.number).toBe(true);
  });
});
