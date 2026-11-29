import { expect, it } from 'vitest';
import { registrationCtaState } from '../../src/components/account/registration-form-state';

const window = { opensAt: '2026-12-01T00:00:00.000Z', closesAt: '2026-12-10T00:00:00.000Z' };
const free = { drawKinds: [], hasGroups: false };
const drawn = { drawKinds: ['MAIN'], hasGroups: false };
const event = (registration: typeof window | null | undefined, subEvents: Array<typeof free | typeof drawn>) =>
  ({ registration, subEvents }) as unknown as Parameters<typeof registrationCtaState>[0];

it('hidden without a window (missing and null alike)', () => {
  expect(registrationCtaState(event(undefined, [free]), new Date('2026-12-02Z'))).toEqual({ kind: 'hidden' });
  expect(registrationCtaState(event(null, [free]), new Date('2026-12-02Z'))).toEqual({ kind: 'hidden' });
});

it('open inside the window while a sub-event has no draw', () => {
  expect(registrationCtaState(event(window, [drawn, free]), new Date('2026-12-02Z'))).toEqual({ kind: 'open' });
});

it('hidden when every sub-event has a draw or groups', () => {
  expect(registrationCtaState(event(window, [drawn, { drawKinds: [], hasGroups: true }]), new Date('2026-12-02Z'))).toEqual({ kind: 'hidden' });
});

it('not yet open before opensAt, closed from closesAt', () => {
  expect(registrationCtaState(event(window, [free]), new Date('2026-11-30Z'))).toEqual({ kind: 'not-yet-open', at: window.opensAt });
  expect(registrationCtaState(event(window, [free]), new Date('2026-12-10T00:00:00Z'))).toEqual({ kind: 'closed' });
});
