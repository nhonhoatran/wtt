import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PublicMatchDetail, PublicSchedule, PublicSide, PublicTie } from '@kamito/shared';
import { TieLineups } from '../../src/components/matches/tie-lineups';
import { SessionTableSchedule } from '../../src/components/schedule/session-table-schedule';
import { PlayerNames } from '../../src/components/players/player-names';
import { SidePlayers } from '../../src/components/players/side-players';
import { TeamRosterTable } from '../../src/components/teams/team-roster-table';
import { getDictionary } from '../../src/i18n/get-dictionary';

const t = getDictionary('vi');
const player = (name: string, slug: string | null = null) => ({ name, nameEn: null, club: null, slug });
const teamSide = (name: string, slug: string): PublicSide => ({ seed: null, quota: null, players: [], team: { slug, name, nameEn: null, club: null } });
const playersSide = (...names: string[]): PublicSide => ({ seed: null, quota: null, players: names.map((n, i) => player(n, `p-${i}`)), team: null });

const tieMatch = { matchNo: 7, side1: teamSide('Đội A', 'doi-a'), side2: teamSide('Đội B', 'doi-b') } as unknown as PublicMatchDetail;
const lineups: NonNullable<PublicTie['lineups']> = {
  side1: [{ slot: 'A', player: player('An', 'an') }, { slot: 'B', player: player('Binh') }],
  side2: [{ slot: 'X', player: player('Chi', 'chi') }],
};

function schedule(sides: [PublicSide, PublicSide]): PublicSchedule {
  const card = {
    matchNo: 5, status: 'SCHEDULED', resultType: null, winnerSide: null, games1: null, games2: null, scheduledAt: null, voided: false,
    subEvent: { code: 'MT', name: 'Đồng đội', nameEn: null }, groupCode: null, round: { code: 'F', number: 1 }, side1: sides[0], side2: sides[1], side1Source: null, side2Source: null,
  };
  return {
    event: { name: 'Giải', nameEn: null, slug: 'giai-1', timezone: 'UTC' },
    sessions: [{ code: 'S1', name: null, nameEn: null, date: '2026-12-05', startsAt: '2026-12-05T08:00:00Z', endsAt: null, venue: null, tables: [{ code: 'T1', displayName: null, matches: [card] }] }],
    filters: { sessions: [], tables: [] },
  } as unknown as PublicSchedule;
}
const renderSchedule = (s: PublicSchedule) => renderToStaticMarkup(createElement(SessionTableSchedule, { schedule: s, locale: 'vi', t }));

describe('TieLineups', () => {
  const html = renderToStaticMarkup(createElement(TieLineups, { match: tieMatch, lineups, locale: 'vi', t }));

  it('names each <dl> by its team heading and keeps no aria-label', () => {
    expect(html).not.toMatch(/aria-label=/);
    for (const side of ['side1', 'side2']) {
      const id = `lineup-7-${side}`;
      expect(html).toContain(`<h3 id="${id}"`);
      expect(html).toContain(`<dl class="`);
      expect(html).toContain(`aria-labelledby="${id}"`);
    }
    expect([...html.matchAll(/<dl[^>]*aria-labelledby="([^"]+)"/g)].map((m) => m[1])).toEqual(['lineup-7-side1', 'lineup-7-side2']);
  });

  it('links public players and leaves private ones as plain text', () => {
    expect(html).toContain('href="/vi/players/an"');
    expect(html).toContain('Binh');
    expect(html).not.toContain('/vi/players/null');
  });
});

describe('SessionTableSchedule team links', () => {
  it('links a team side to the team page of its event', () => {
    const html = renderSchedule(schedule([teamSide('Đội A', 'doi-a'), teamSide('Đội B', 'doi-b')]));
    expect(html).toContain('href="/vi/events/giai-1/teams/doi-a"');
    expect(html).toContain('href="/vi/events/giai-1/teams/doi-b"');
  });

  it('renders singles and doubles sides exactly as SidePlayers does without an event slug', () => {
    const [one, two] = [playersSide('Lan'), playersSide('Minh', 'Nam')];
    const html = renderSchedule(schedule([one, two]));
    expect(html).not.toContain('/teams/');
    for (const side of [one, two]) {
      const plain = renderToStaticMarkup(createElement(SidePlayers, { side, locale: 'vi' }));
      expect(renderToStaticMarkup(createElement(SidePlayers, { side, locale: 'vi', eventSlug: 'giai-1' }))).toBe(plain);
      expect(html).toContain(plain);
    }
  });
});

describe('PlayerNames and TeamRosterTable', () => {
  it('PlayerNames renders the same markup as a player-only side', () => {
    const players = [player('An', 'an'), player('Binh')];
    expect(renderToStaticMarkup(createElement(PlayerNames, { players, locale: 'vi' })))
      .toBe(renderToStaticMarkup(createElement(SidePlayers, { side: { seed: null, quota: null, players, team: null }, locale: 'vi' })));
  });

  it('the roster keeps member names, profile links and the captain mark', () => {
    const members = [{ ...player('An', 'an'), isCaptain: true }, { ...player('Binh'), club: 'CLB 2', isCaptain: false }];
    const html = renderToStaticMarkup(createElement(TeamRosterTable, { members, caption: 'Thành viên', locale: 'vi', t }));
    expect(html).toContain('<a class="');
    expect(html).toContain('href="/vi/players/an"');
    expect(html).toContain(t.teams.captain);
    expect(html).toContain('CLB 2');
    expect(html.split(t.teams.captain)).toHaveLength(2);
  });
});

describe('SessionTableSchedule empty side', () => {
  it('renders a TBD side without a link', () => {
    const html = renderSchedule(schedule([null as unknown as PublicSide, null as unknown as PublicSide]));
    expect(html).not.toContain('/teams/');
    expect(html).not.toContain('/players/');
    expect(html).toContain('/vi/events/giai-1/matches/5');
  });
});
