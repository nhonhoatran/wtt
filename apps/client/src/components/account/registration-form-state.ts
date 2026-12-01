import { type PublicEventDetail, type PublicRegistrationSubEvent, isSafeText, registrationWindowState, subEventRegistrationOpen } from '@kamito/shared';
import type { NewProfileFieldValues } from './new-profile-fields';
import { isNewProfileValid, todayIso } from './new-profile-form-state';

/** The site's default zone, for instants that carry no event of their own (claim and registration dates). */
export const ACCOUNT_TIME_ZONE = 'Asia/Ho_Chi_Minh';

/** A doubles partner typed by the registrant; `null` in the form values means the disclosure is closed. */
export interface ProposedPartnerValues extends NewProfileFieldValues {
  consent: boolean;
}

export interface RegistrationFormValues {
  subEventId: string;
  playerId: string;
  partnerId: string;
  proposed?: ProposedPartnerValues | null;
}

/** Only sub-events the server marked open are offered. */
export const openSubEvents = (subEvents: readonly PublicRegistrationSubEvent[]) => subEvents.filter((s) => s.open);

export const needsPartner = (subEvent: PublicRegistrationSubEvent | undefined): boolean => subEvent?.competitorKind === 'DOUBLES';

/** A men or women sub-event fixes the typed partner's gender (a mixed or open one leaves it free). */
export function lockedPartnerGender(subEvent: Pick<PublicRegistrationSubEvent, 'genderRule'> | undefined): 'MALE' | 'FEMALE' | undefined {
  if (subEvent?.genderRule === 'MEN') return 'MALE';
  return subEvent?.genderRule === 'WOMEN' ? 'FEMALE' : undefined;
}

/** The API trims, then refuses control and bidi characters; the form says so on the field instead of just disabling submit (typed partner and new-profile fields). */
export const hasUnsafeText = (value: string): boolean => !isSafeText(value.trim());

/** What the API accepts for a typed partner: the four person fields (text it would refuse included) and the consent tick. */
export function isProposedPartnerValid(partner: ProposedPartnerValues, today: string): boolean {
  return partner.consent && isNewProfileValid(partner, today) && !hasUnsafeText(partner.fullName) && !hasUnsafeText(partner.club);
}

/**
 * Submit stays disabled until the sub-event, the own player and (for doubles) either a different picked partner or a
 * complete typed one are chosen; the two exclude each other.
 */
export function isRegistrationValid(values: RegistrationFormValues, subEvents: readonly PublicRegistrationSubEvent[], today: string = todayIso()): boolean {
  const subEvent = subEvents.find((s) => s.id === values.subEventId && s.open);
  if (!subEvent || !values.playerId) return false;
  if (!needsPartner(subEvent)) return true;
  if (values.proposed) return !values.partnerId && isProposedPartnerValid(values.proposed, today);
  return Boolean(values.partnerId) && values.partnerId !== values.playerId;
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
