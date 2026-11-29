import { describe, expect, it } from 'vitest';
import { registrationWindowState, subEventRegistrationOpen } from './registration-window.js';

const window = { opensAt: '2026-12-01T00:00:00.000Z', closesAt: new Date('2026-12-10T00:00:00.000Z') };

describe('registrationWindowState', () => {
  it('is DISABLED without a window', () => {
    expect(registrationWindowState(null, new Date())).toBe('DISABLED');
    expect(registrationWindowState(undefined, new Date())).toBe('DISABLED');
  });
  it('is inclusive at opensAt and exclusive at closesAt', () => {
    expect(registrationWindowState(window, new Date('2026-11-30T23:59:59.999Z'))).toBe('NOT_YET_OPEN');
    expect(registrationWindowState(window, new Date('2026-12-01T00:00:00.000Z'))).toBe('OPEN');
    expect(registrationWindowState(window, new Date('2026-12-09T23:59:59.999Z'))).toBe('OPEN');
    expect(registrationWindowState(window, new Date('2026-12-10T00:00:00.000Z'))).toBe('CLOSED');
  });
  it('treats unparsable instants as DISABLED', () => {
    expect(registrationWindowState({ opensAt: 'x', closesAt: 'y' }, new Date())).toBe('DISABLED');
  });
});

describe('subEventRegistrationOpen', () => {
  it('requires an open window and no published draw', () => {
    expect(subEventRegistrationOpen('OPEN', false)).toBe(true);
    expect(subEventRegistrationOpen('OPEN', true)).toBe(false);
    expect(subEventRegistrationOpen('CLOSED', false)).toBe(false);
    expect(subEventRegistrationOpen('NOT_YET_OPEN', false)).toBe(false);
    expect(subEventRegistrationOpen('DISABLED', false)).toBe(false);
  });
});
