import { type PublicEventDetail, type PublicRegistrationSubEvent, registrationWindowState, subEventRegistrationOpen } from '@kamito/shared';

/** The site's default zone, for instants that carry no event of their own (claim and registration dates). */
export const ACCOUNT_TIME_ZONE = 'Asia/Ho_Chi_Minh';

export interface RegistrationFormValues {
  subEventId: string;
  playerId: string;
  partnerId: string;
}

/** Only sub-events the server marked open are offered. */
export const openSubEvents = (subEvents: readonly PublicRegistrationSubEvent[]) => subEvents.filter((s) => s.open);

export const needsPartner = (subEvent: PublicRegistrationSubEvent | undefined): boolean => subEvent?.competitorKind === 'DOUBLES';

/** Submit stays disabled until the sub-event, the own player and (for doubles) a different partner are chosen. */
export function isRegistrationValid(values: RegistrationFormValues, subEvents: readonly PublicRegistrationSubEvent[]): boolean {
  const subEvent = subEvents.find((s) => s.id === values.subEventId && s.open);
  if (!subEvent || !values.playerId) return false;
  return needsPartner(subEvent) ? Boolean(values.partnerId) && values.partnerId !== values.playerId : true;
}

export type RegistrationCtaState = { kind: 'hidden' } | { kind: 'open' } | { kind: 'not-yet-open'; at: string } | { kind: 'closed' };

/** What the event page shows: a link while the window is open and a sub-event has no published draw, a note before/after. */
export function registrationCtaState(event: Pick<PublicEventDetail, 'registration' | 'subEvents'>, now: Date): RegistrationCtaState {
  const window = event.registration ?? null;
  const state = registrationWindowState(window, now);
  if (!window || state === 'DISABLED') return { kind: 'hidden' };
  if (state === 'NOT_YET_OPEN') return { kind: 'not-yet-open', at: window.opensAt };
  if (state === 'CLOSED') return { kind: 'closed' };
  const anyOpen = event.subEvents.some((s) => subEventRegistrationOpen(state, s.drawKinds.length > 0 || s.hasGroups));
  return anyOpen ? { kind: 'open' } : { kind: 'hidden' };
}
