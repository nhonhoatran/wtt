import { describe, expect, it } from 'vitest';
import type { PublicSide } from '@kamito/shared';
import { sideClubs, sideName } from '../../src/components/matches/side-name';

const player = (name: string, nameEn: string | null, club: string | null) => ({ name, nameEn, club, slug: null });
const side = (players: PublicSide['players'], team: PublicSide['team'] = null): PublicSide => ({ seed: null, quota: null, players, team });

const team = side([], { slug: 'doi-ha-noi', name: 'Đội Hà Nội', nameEn: 'Hanoi Team', club: 'CLB Thăng Long' });

describe('sideName', () => {
  it('names a team side by its team, in the page language', () => {
    expect(sideName('vi', team)).toBe('Đội Hà Nội');
    expect(sideName('en', team)).toBe('Hanoi Team');
  });

  it('falls back to the Vietnamese team name when there is no English one', () => {
    expect(sideName('en', side([], { slug: 'x', name: 'Đội Huế', nameEn: null, club: null }))).toBe('Đội Huế');
  });

  it('keeps players and pairs as before', () => {
    expect(sideName('vi', side([player('An', 'Anne', 'A')]))).toBe('An');
    expect(sideName('en', side([player('An', 'Anne', 'A'), player('Bình', null, 'B')]))).toBe('Anne / Bình');
    expect(sideName('vi', null)).toBe('');
  });
});

describe('sideClubs', () => {
  it('gives the team club, or nothing when the team has none', () => {
    expect(sideClubs(team)).toBe('CLB Thăng Long');
    expect(sideClubs(side([], { slug: 'x', name: 'Đội Huế', nameEn: null, club: null }))).toBe('');
  });

  it('keeps player clubs as before', () => {
    expect(sideClubs(side([player('An', null, 'A'), player('Bình', null, 'A')]))).toBe('A');
    expect(sideClubs(side([player('An', null, 'A'), player('Bình', null, 'B')]))).toBe('A / B');
    expect(sideClubs(null)).toBe('');
  });
});
