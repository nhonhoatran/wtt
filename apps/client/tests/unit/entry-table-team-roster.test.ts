import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PublicEntryItem, PublicPlayerName } from '@kamito/shared';
import { EntryTable } from '../../src/components/players/entry-table';
import { getDictionary } from '../../src/i18n/get-dictionary';

const dict = getDictionary('vi');
const player = (name: string, nameEn: string | null = null): PublicPlayerName => ({ name, nameEn, club: null, slug: null });
const team = (roster?: PublicPlayerName[]): PublicEntryItem => ({
  seed: null,
  quota: null,
  players: [],
  team: { slug: 'ha-noi', name: 'Hà Nội', nameEn: null, club: 'CLB Hà Nội' },
  ...(roster ? { roster } : {}),
});
const render = (items: PublicEntryItem[], locale: 'vi' | 'en' = 'vi') =>
  renderToStaticMarkup(createElement(EntryTable, { items, locale, caption: 'Đội', t: dict.players, eventSlug: 'giai-a', rosterLabel: dict.teams.members }));

describe('entry table team roster line', () => {
  it('renders the hidden label and the names in order under a team name when roster is present', () => {
    const html = render([team([player('Nguyễn An'), player('Trần Bình', 'Tran Binh')])]);
    expect(html).toContain(`<span class="visually-hidden">${dict.teams.members}: </span>`);
    expect(html).toContain('Nguyễn An, Trần Bình');
    expect(html.indexOf('Hà Nội</a>')).toBeLessThan(html.indexOf('Nguyễn An'));
  });

  it('picks the English name in the en locale', () => {
    expect(render([team([player('Trần Bình', 'Tran Binh')])], 'en')).toContain('Tran Binh');
  });

  it('adds nothing when roster is absent or empty, and leaves singles and doubles alone', () => {
    const plain = render([team()]);
    expect(plain).not.toContain('visually-hidden">' + dict.teams.members);
    expect(render([team([])])).toBe(plain);
    const single: PublicEntryItem = { seed: 1, quota: null, players: [player('Lê Cường')], team: null };
    const html = render([single]);
    expect(html).toContain('Lê Cường');
    expect(html).not.toContain(dict.teams.members);
  });
});
