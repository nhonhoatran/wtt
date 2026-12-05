import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { PublicGroup, PublicGroupStandingRow } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { GroupStandings } from '../../src/components/groups/group-standings';
import { getDictionary } from '../../src/i18n/get-dictionary';
import type { Locale } from '../../src/i18n/locales';

const row = (rank: number, name: string, byLot: boolean): PublicGroupStandingRow => ({
  rank,
  side: { seed: null, quota: null, players: [{ name, nameEn: name, club: null, slug: null }], team: null },
  played: 2,
  won: 1,
  lost: 1,
  matchPoints: 3,
  gamesFor: 3,
  gamesAgainst: 3,
  rubbersFor: 0,
  rubbersAgainst: 0,
  qualified: rank < 3,
  byLot,
});

const render = (locale: Locale, standings: PublicGroupStandingRow[]) => {
  const group: PublicGroup = { code: 'A', standings, matches: [] };
  return renderToStaticMarkup(createElement(GroupStandings, { group, locale, t: getDictionary(locale).groups, headingId: 'group-A', members: null }));
};

describe('group standings lot mark', () => {
  it('marks lot-decided ranks and prints the note once', () => {
    const html = render('vi', [row(1, 'An', true), row(2, 'Bình', true), row(3, 'Cường', true)]);
    expect(html.match(/Bốc thăm/g)).toHaveLength(3);
    expect(html.match(/Có thứ hạng xếp bằng bốc thăm tự động\./g)).toHaveLength(1);
  });

  it('shows neither mark nor note when no row was decided by lot', () => {
    const html = render('vi', [row(1, 'An', false), row(2, 'Bình', false)]);
    expect(html).not.toContain('Bốc thăm');
    expect(html).not.toContain('bốc thăm');
  });

  it('marks only the rows that were decided by lot', () => {
    const html = render('en', [row(1, 'An', true), row(2, 'Bình', true), row(3, 'Cường', false)]);
    expect(html.match(/By lot/g)).toHaveLength(2);
    expect(html).toContain('Some places were decided by an automatic draw of lots.');
  });
});
