export type RegistrationWindowState = 'DISABLED' | 'NOT_YET_OPEN' | 'OPEN' | 'CLOSED';

export interface RegistrationWindowInstants {
  opensAt: Date | string;
  closesAt: Date | string;
}

/** Evaluated at request time (never cached): `opensAt <= now < closesAt` is OPEN; no window means online registration is off. */
export function registrationWindowState(window: RegistrationWindowInstants | null | undefined, now: Date): RegistrationWindowState {
  if (!window) return 'DISABLED';
  const opens = new Date(window.opensAt).getTime();
  const closes = new Date(window.closesAt).getTime();
  const at = now.getTime();
  if (Number.isNaN(opens) || Number.isNaN(closes)) return 'DISABLED';
  if (at < opens) return 'NOT_YET_OPEN';
  return at < closes ? 'OPEN' : 'CLOSED';
}

/** A sub-event takes online registrations only while the window is open and its draw is not yet published. */
export const subEventRegistrationOpen = (state: RegistrationWindowState, hasPublishedDraw: boolean): boolean => state === 'OPEN' && !hasPublishedDraw;
