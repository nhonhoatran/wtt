import type { PublicRegistrationSubEvent } from '@kamito/shared';
import { expect, it } from 'vitest';
import { isRegistrationValid, needsPartner, openSubEvents } from '../../src/components/account/registration-form-state';

const sub = (id: string, competitorKind: 'SINGLES' | 'DOUBLES', open = true): PublicRegistrationSubEvent => ({ id, code: id, name: id, nameEn: null, competitorKind, genderRule: 'OPEN', open, feeVnd: 0 });
const subs = [sub('s1', 'SINGLES'), sub('d1', 'DOUBLES'), sub('s2', 'SINGLES', false)];

it('offers open sub-events only', () => {
  expect(openSubEvents(subs).map((s) => s.id)).toEqual(['s1', 'd1']);
});

it('needs a partner for doubles only', () => {
  expect(needsPartner(subs[1])).toBe(true);
  expect(needsPartner(subs[0])).toBe(false);
  expect(needsPartner(undefined)).toBe(false);
});

it('singles needs sub-event and own player', () => {
  expect(isRegistrationValid({ subEventId: 's1', playerId: 'p1', partnerId: '' }, subs)).toBe(true);
  expect(isRegistrationValid({ subEventId: 's1', playerId: '', partnerId: '' }, subs)).toBe(false);
  expect(isRegistrationValid({ subEventId: '', playerId: 'p1', partnerId: '' }, subs)).toBe(false);
});

it('doubles needs a partner who is not the own player', () => {
  expect(isRegistrationValid({ subEventId: 'd1', playerId: 'p1', partnerId: '' }, subs)).toBe(false);
  expect(isRegistrationValid({ subEventId: 'd1', playerId: 'p1', partnerId: 'p1' }, subs)).toBe(false);
  expect(isRegistrationValid({ subEventId: 'd1', playerId: 'p1', partnerId: 'p2' }, subs)).toBe(true);
});

it('rejects a closed or unknown sub-event', () => {
  expect(isRegistrationValid({ subEventId: 's2', playerId: 'p1', partnerId: '' }, subs)).toBe(false);
  expect(isRegistrationValid({ subEventId: 'zz', playerId: 'p1', partnerId: '' }, subs)).toBe(false);
});
