import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/public-rate-limit', () => ({ clientIp: () => '10.0.0.4' }));
vi.mock('../../src/lib/server-env', () => ({ serverEnv: {} }));
import { staffPath } from '../../src/lib/mobile-staff-route';

const routes: [string, string][] = [
  ['POST', 'auth/sign-in'], ['GET', 'auth/me'],
  ['POST', 'auth/change-password'], ['POST', 'auth/sign-out'],
  ['GET', 'umpire/matches'], ['GET', 'umpire/matches/m-1'],
  ['GET', 'umpire/matches/m-1/live'], ['POST', 'umpire/matches/m-1/start'],
  ['POST', 'umpire/matches/m-1/points'], ['POST', 'umpire/matches/m-1/save-progress'],
  ['POST', 'umpire/matches/m-1/confirm'], ['POST', 'umpire/matches/m-1/finish'],
  ['DELETE', 'umpire/matches/m-1/finish'],
];
const path = (method: string, value: string, query = '') =>
  staffPath(method, value.split('/'), new URLSearchParams(query));

describe('native staff gateway allowlist', () => {
  it.each(routes)('allows %s %s', (method, value) => {
    expect(path(method, value)).toBe(value);
  });

  it.each(routes)('rejects all unlisted methods for %s %s', (allowed, value) => {
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']) {
      if (method === allowed || (value.endsWith('/finish') && ['POST', 'DELETE'].includes(method))) continue;
      expect(path(method, value)).toBeNull();
    }
  });

  it('preserves validated search, paging and assignment filters without selecting an upstream', () => {
    const query = new URLSearchParams({ page: '2', pageSize: '20', status: 'OPEN', q: 'Hà Nội', eventId: 'event_1' });
    expect(staffPath('GET', ['umpire', 'matches'], query)).toBe(`umpire/matches?${query}`);
    for (const status of ['SCHEDULED', 'LIVE', 'OFFICIAL']) {
      expect(path('GET', 'umpire/matches', `status=${status}`)).toBe(`umpire/matches?status=${status}`);
    }
  });

  it.each([
    '', 'admin/users', 'auth/sign-up', 'auth/sign-in/email', 'auth/reset-password',
    'umpire', 'umpire/matches/m-1/amend-scores', 'umpire/matches/m-1/reopen',
    'umpire/matches/m-1/points/extra', 'umpire/matches/../live',
    'umpire/matches/%2e%2e/live', 'umpire/matches/a%2Fb/live',
    `umpire/matches/${'a'.repeat(101)}/live`, 'https://evil.test/admin',
  ])('denies unlisted or unsafe path %s', (value) => {
    expect(path('GET', value)).toBeNull();
    expect(path('POST', value)).toBeNull();
  });

  it.each([
    'page=0', 'page=-1', 'page=1.5', 'page=1e2', 'page=10000', 'pageSize=0',
    'page=1&page=2', 'q=&q=x', 'status=OPEN&status=LIVE', 'eventId=a&eventId=b',
    'status=COMPLETED', 'status=LIVE,OFFICIAL', 'eventId=', 'eventId=../x',
    `q=${'x'.repeat(101)}`, 'url=https://evil.test', 'toString=x', '__proto__=x',
    'include=conflicts', 'filter[umpireId]=other-user', 'sort=matchNo',
  ])('denies unsafe list query %s', (query) => {
    expect(path('GET', 'umpire/matches', query)).toBeNull();
  });

  it.each(routes.filter(([, value]) => value !== 'umpire/matches'))(
    'denies extra query fields on %s %s', (method, value) => {
      expect(path(method, value, 'url=https://evil.test')).toBeNull();
    },
  );
});
