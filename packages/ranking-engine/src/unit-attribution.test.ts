import { describe, expect, it } from 'vitest';
import { attributeLedgerUnit, type UnitLedgerRow, type UnitStint } from './unit-table.js';

const row = (over: Partial<UnitLedgerRow> = {}): UnitLedgerRow => ({
  id: 'l1',
  playerId: 'p1',
  points: 10,
  earnedAt: '2026-06-15',
  expiresAt: '2027-06-15',
  entryUnitId: null,
  ...over,
});
const stint = (unitId: string, fromDate: string, toDate: string | null): UnitStint => ({ unitId, fromDate, toDate });

describe('attributeLedgerUnit', () => {
  it('entry unit wins over any stint', () => {
    expect(attributeLedgerUnit(row({ entryUnitId: 'A' }), [stint('B', '2026-01-01', null)])).toBe('A');
  });

  it('falls back to the stint covering earnedAt, inclusive at both ends', () => {
    const stints = [stint('A', '2026-01-01', '2026-06-15'), stint('B', '2026-06-16', null)];
    expect(attributeLedgerUnit(row({ earnedAt: '2026-06-15' }), stints)).toBe('A');
    expect(attributeLedgerUnit(row({ earnedAt: '2026-06-16' }), stints)).toBe('B');
    expect(attributeLedgerUnit(row({ earnedAt: '2026-01-01' }), stints)).toBe('A');
  });

  it('uses an open stint', () => {
    expect(attributeLedgerUnit(row({ earnedAt: '2030-01-01' }), [stint('A', '2026-01-01', null)])).toBe('A');
  });

  it('returns null before the first stint or without stints', () => {
    expect(attributeLedgerUnit(row({ earnedAt: '2025-12-31' }), [stint('A', '2026-01-01', null)])).toBeNull();
    expect(attributeLedgerUnit(row(), [])).toBeNull();
  });

  it('keeps the old unit for an event before a later transfer', () => {
    const stints = [stint('A', '2025-01-01', '2026-07-01'), stint('B', '2026-07-02', null)];
    expect(attributeLedgerUnit(row({ earnedAt: '2026-03-01' }), stints)).toBe('A');
  });
});
