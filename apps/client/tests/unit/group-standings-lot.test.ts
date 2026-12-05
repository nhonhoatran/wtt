import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { PublicBestPlaced, PublicGroup, PublicGroupStandingRow } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { BestPlacedStandings } from '../../src/components/groups/best-placed-standings';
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
    expect(html.match(/Bốc thăm/g)).toHaveLength(6); // 3 marks, each once in the rank cell and once under the name (phones)
    expect(html.match(/Có thứ hạng xếp bằng bốc thăm tự động\./g)).toHaveLength(1);
  });

  it('shows neither mark nor note when no row was decided by lot', () => {
    const html = render('vi', [row(1, 'An', false), row(2, 'Bình', false)]);
    expect(html).not.toContain('Bốc thăm');
    expect(html).not.toContain('bốc thăm');
  });

  it('marks only the rows that were decided by lot', () => {
    const html = render('en', [row(1, 'An', true), row(2, 'Bình', true), row(3, 'Cường', false)]);
    expect(html.match(/By lot/g)).toHaveLength(4); // 2 marks, each rendered in the rank cell and under the name
    expect(html).toContain('Some places were decided by an automatic draw of lots.');
  });
});

describe('best-placed table lot mark', () => {
  const bestPlaced = (final: boolean): PublicBestPlaced => ({
    place: 2,
    slots: 1,
    final,
    rows: [row(1, 'An', true), row(2, 'Bình', true)].map(({ rank, side, played, won, lost, matchPoints, gamesFor, gamesAgainst, qualified, byLot }) => ({ rank: rank as number, group: 'A', side, played, won, lost, matchPoints, gamesFor, gamesAgainst, qualified, byLot })),
  });
  const render = (final: boolean) => renderToStaticMarkup(createElement(BestPlacedStandings, { bestPlaced: bestPlaced(final), mixedSizes: false, locale: 'vi', t: getDictionary('vi').groups, headingId: 'best-placed' }));

  it('hides the lot mark while the table is provisional', () => {
    expect(render(false)).not.toMatch(/Bốc thăm/);
  });

  it('shows the lot mark once the table is final', () => {
    // each mark is rendered twice: in the rank cell (wide) and under the name (phones)
    expect(render(true).match(/Bốc thăm/g)).toHaveLength(4);
  });

  it('keeps a space between the rank and the mark', () => {
    expect(render(true)).toMatch(/1 <span class="[^"]*lotMark[^"]*">Bốc thăm/);
  });
});
