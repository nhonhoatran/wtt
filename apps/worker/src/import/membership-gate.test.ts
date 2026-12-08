import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@kamito/db';
import { commitRow } from './commit-row.js';
import type { BatchState, CommitSettings } from './commit-types.js';
import type { RowData } from './import-row-types.js';
import { buildPlayerIndex, type KnownPlayer } from './player-matcher.js';
import { RowEvaluator, competitorKey, type EvaluationContext } from './row-evaluator.js';
import type { SubEventInfo } from './entry-row-mapper.js';

vi.mock('@kamito/db', () => ({
  confirmedEntryCount: vi.fn(async () => 0),
  orderPairIds: (a: string, b: string) => [a, b].sort(),
  playersAlreadyEntered: vi.fn(async () => []),
}));
vi.mock('./commit-entry-write.js', () => ({ writeEntry: vi.fn(async () => ({ ok: true, entities: { entryId: 'e1' } })) }));

const subEvent: SubEventInfo = { id: 'se1', code: 'MS', competitorKind: 'SINGLES', genderRule: 'OPEN', hasQualifying: false, maxEntries: null, category: null };
const player: KnownPlayer = { id: 'p1', code: 'P001', fullName: 'Nguyen Van A', normalizedName: 'nguyen van a', gender: 'MALE', birthYear: 1990, club: null };
const index = buildPlayerIndex([player]);
const startDate = new Date('2027-01-01');

const context = (over: Partial<EvaluationContext> = {}): EvaluationContext => ({
  subEvents: new Map([['MS', subEvent]]), index, ageMethod: 'BIRTH_YEAR', eventStartDate: startDate, currentYear: 2026,
  existingEntries: new Map(), enteredPlayers: new Set(), existingSeeds: new Map(), unitsByCode: new Map(), ...over,
});
const gate = (validIds: string[]) => ({ required: true, year: 2027, validIds: new Set(validIds) });
const evaluate = (ctx: EvaluationContext, raw: Record<string, string | number>) => new RowEvaluator(ctx).evaluate(2, { subEventCode: 'MS', ...raw } as never);

describe('row evaluator: membership gate', () => {
  it('is silent while the switch is off', () => {
    expect(evaluate(context(), { player1Code: 'P001' }).status).toBe('VALID');
    expect(evaluate(context({ membership: { ...gate([]), required: false } }), { player1Code: 'P001' }).status).toBe('VALID');
  });

  it('marks a known player without a membership as an error naming the year', () => {
    const row = evaluate(context({ membership: gate([]) }), { player1Code: 'P001' });
    expect(row.status).toBe('ERROR');
    expect(row.messages[0]).toBe('Nguyen Van A chưa có hội viên năm 2027 (chưa đóng phí hoặc chưa được miễn)');
    expect(row.data.overridable).toBeUndefined();
    expect(evaluate(context({ membership: gate(['p1']) }), { player1Code: 'P001' }).status).toBe('VALID');
  });

  it('tells a brand-new player to get a profile first', () => {
    const row = evaluate(context({ membership: gate(['p1']) }), { player1Name: 'Nguoi Moi', player1Gender: 'Nam', player1BirthYear: 1995 });
    expect(row.status).toBe('ERROR');
    expect(row.messages[0]).toContain('chưa có hồ sơ VĐV');
  });

  it('does not re-check an update of an already confirmed entry', () => {
    const existingEntries = new Map([[competitorKey('se1', ['p1']), { id: 'e1' }]]);
    const row = evaluate(context({ membership: gate([]), existingEntries }), { player1Code: 'P001', seed: 3 });
    expect(row.status).toBe('VALID');
    expect(row.plannedAction).toBe('UPDATE_ENTRY');
  });
});

describe('commit row: membership gate', () => {
  const data: RowData = { subEventCode: 'MS', subEventId: 'se1', stage: 'MAIN', quotaType: 'DIRECT', seed: null, notes: null, players: [{ slot: 1, code: 'P001', fullName: 'Nguyen Van A', gender: 'MALE', birthYear: 1990, club: null, action: 'LINK_PLAYER', playerId: 'p1', newPlayerKey: null }] };
  const settings = (required: boolean): CommitSettings => ({
    jobId: 'j', actorId: 'a', overrideReason: 'ADMIN', ageMethod: 'BIRTH_YEAR', codeFormat: { prefix: 'T', digits: 3 }, countryCode: 'VIE',
    eventStartDate: startDate, membership: { required, year: 2027 }, subEventsById: new Map([['se1', subEvent]]),
  });
  // The batch loads the players of its rows into `known` before commitRow runs.
  const state = (): BatchState => ({ createdByKey: new Map(), touchedEntries: new Set(), known: new Map([['p1', player]]), audits: [] });
  const tx = (membershipIds: string[], entryStatus?: 'CONFIRMED' | 'WITHDRAWN') => ({
    membership: { findMany: vi.fn(async () => membershipIds.map((playerId) => ({ playerId }))) },
    competitor: { findUnique: vi.fn(async () => (entryStatus ? { id: 'c1' } : null)) },
    entry: { findUnique: vi.fn(async () => (entryStatus ? { id: 'e1', status: entryStatus, stage: 'MAIN', quotaType: 'DIRECT', seed: null, notes: null, unitId: null, eligibilityOverrideReason: null } : null)), findFirst: vi.fn(async () => null) },
  });
  const run = (t: ReturnType<typeof tx>, required: boolean) => commitRow(t as unknown as Prisma.TransactionClient, data, null, settings(required), index, state());

  it('queries nothing while the switch is off', async () => {
    const t = tx([]);
    expect((await run(t, false)).ok).toBe(true);
    expect(t.membership.findMany).not.toHaveBeenCalled();
  });

  it('refuses a player without a membership even with an override reason, and accepts one with', async () => {
    const refused = await run(tx([]), true);
    expect(refused).toMatchObject({ ok: false });
    expect((refused as { messages: string[] }).messages[0]).toContain('chưa có hội viên năm 2027');
    expect((await run(tx(['p1']), true)).ok).toBe(true);
  });

  it('skips an update of a confirmed entry but gates a withdrawn one', async () => {
    const confirmed = tx([], 'CONFIRMED');
    expect((await run(confirmed, true)).ok).toBe(true);
    expect(confirmed.membership.findMany).not.toHaveBeenCalled();
    expect((await run(tx([], 'WITHDRAWN'), true)).ok).toBe(false);
  });
});
