import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PublicMatchDetail, PublicTie, PublicTieRubber } from '@kamito/shared';
import { TieRubbersTable, slotLabels } from '../../src/components/matches/tie-rubbers-table';
import { getDictionary } from '../../src/i18n/get-dictionary';

const t = getDictionary('vi');
const player = (name: string) => ({ name, nameEn: null, club: null, slug: null });
const team = (name: string) => ({ seed: null, quota: null, players: [], team: { slug: name.toLowerCase(), name, nameEn: null, club: null } });

const rubber = (number: number): PublicTieRubber => ({
  number, kind: 'SINGLES', side1Slots: ['A'], side2Slots: ['X'], side1Players: [player(`An ${number}`)], side2Players: [player(`Chi ${number}`)],
  state: 'SCHEDULED', resultType: null, winnerSide: null, games1: null, games2: null, games: [],
});
const match = { side1: team('Đội A'), side2: team('Đội B') } as unknown as PublicMatchDetail;
const render = (tie: PublicTie) => renderToStaticMarkup(createElement(TieRubbersTable, { match, tie, locale: 'vi', t }));

describe('TieRubbersTable', () => {
  it('names no rubber player while the order of play is not public, whatever the rubbers carry', () => {
    const html = render({ format: 'FIVE_SINGLES', lineups: null, rubbers: [rubber(1), rubber(2)] });
    expect(html).not.toContain('An 1');
    expect(html).not.toContain('Chi 2');
    expect(html).toContain('Trận 1');
  });

  it('names rubber players once the order of play is public', () => {
    const html = render({ format: 'FIVE_SINGLES', lineups: { side1: [], side2: [] }, rubbers: [rubber(1)] });
    expect(html).toContain('An 1');
    expect(html).toContain('Chi 1');
  });
});

describe('slotLabels', () => {
  it('reads a free doubles pair (D1/D2) as one "Đôi" chip', () => {
    expect(slotLabels(['D1', 'D2'], t.match)).toEqual(['Đôi']);
    expect(slotLabels(['D1', 'D2'], getDictionary('en').match)).toEqual(['Doubles']);
  });

  it('keeps order letters, a lettered doubles pair and an empty list as they are', () => {
    expect(slotLabels(['A'], t.match)).toEqual(['A']);
    expect(slotLabels(['B', 'C'], t.match)).toEqual(['B', 'C']);
    expect(slotLabels([], t.match)).toEqual([]);
  });
});
