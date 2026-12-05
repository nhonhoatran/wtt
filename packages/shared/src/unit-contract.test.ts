import { describe, expect, it } from 'vitest';
import {
  createUnitBody,
  normalizeUnitKey,
  playerUnitStintBody,
  UNIT_ERROR_CODES,
  UNIT_KIND_LABELS,
  UNIT_KINDS,
  updatePlayerUnitStintBody,
  updateUnitBody,
} from './unit-contract.js';

const UUID = '3f2a6f9e-8d57-4c1b-9a53-0f6b7a1d2c34';

describe('unit bodies', () => {
  it('upper-cases the code and clears an empty English name', () => {
    const parsed = createUnitBody.parse({ code: ' hn-1 ', name: ' Hà Nội ', nameEn: '  ', kind: 'PROVINCE' });
    expect(parsed).toMatchObject({ code: 'HN-1', name: 'Hà Nội', nameEn: null, kind: 'PROVINCE' });
  });

  it('rejects a bad code, a missing name and an unknown kind', () => {
    expect(createUnitBody.safeParse({ code: 'a b', name: 'X', kind: 'CLUB' }).success).toBe(false);
    expect(createUnitBody.safeParse({ code: 'A', name: ' ', kind: 'CLUB' }).success).toBe(false);
    expect(createUnitBody.safeParse({ code: 'A', name: 'X', kind: 'TEAM' }).success).toBe(false);
  });

  it('update is partial', () => {
    expect(updateUnitBody.parse({ isActive: false })).toEqual({ isActive: false });
  });

  it('labels cover every kind and error codes are the documented four', () => {
    expect(Object.keys(UNIT_KIND_LABELS)).toEqual([...UNIT_KINDS]);
    expect(UNIT_ERROR_CODES).toHaveLength(4);
  });
});

describe('stint bodies', () => {
  it('accepts a transfer and trims the note', () => {
    expect(playerUnitStintBody.parse({ unitId: UUID, fromDate: '2026-12-05', note: ' chuyển ' })).toEqual({ unitId: UUID, fromDate: '2026-12-05', note: 'chuyển' });
  });

  it('rejects impossible dates and long notes', () => {
    expect(playerUnitStintBody.safeParse({ unitId: UUID, fromDate: '2026-02-30' }).success).toBe(false);
    expect(playerUnitStintBody.safeParse({ unitId: UUID, fromDate: '05/12/2026' }).success).toBe(false);
    expect(playerUnitStintBody.safeParse({ unitId: UUID, fromDate: '2026-12-05', note: 'x'.repeat(201) }).success).toBe(false);
    expect(playerUnitStintBody.safeParse({ unitId: 'nope', fromDate: '2026-12-05' }).success).toBe(false);
  });

  it('update allows toDate null to re-open a stint', () => {
    expect(updatePlayerUnitStintBody.parse({ toDate: null })).toEqual({ toDate: null });
    expect(updatePlayerUnitStintBody.safeParse({ toDate: '2026-13-01' }).success).toBe(false);
  });
});

describe('normalizeUnitKey', () => {
  it('groups spellings of one unit', () => {
    expect(normalizeUnitKey('CLB Hà  Nội')).toBe(normalizeUnitKey('ha noi'));
    expect(normalizeUnitKey('Hà Nội')).toBe('ha noi');
  });

  it('strips unit-kind prefixes, also stacked ones', () => {
    expect(normalizeUnitKey('Đoàn TP. Hồ Chí Minh')).toBe('ho chi minh');
    expect(normalizeUnitKey('Câu lạc bộ Quân Đội')).toBe('quan doi');
    expect(normalizeUnitKey('Club  Sài-Gòn')).toBe('sai gon');
    expect(normalizeUnitKey('Tỉnh Bắc Ninh')).toBe('bac ninh');
  });

  it('keeps prefix-looking letters inside a word and a lone prefix word', () => {
    expect(normalizeUnitKey('Tinhoa')).toBe('tinhoa');
    expect(normalizeUnitKey('CLB')).toBe('clb');
  });

  it('is empty for blank input', () => {
    expect(normalizeUnitKey('  ..  ')).toBe('');
  });
});
