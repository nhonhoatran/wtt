import Link from 'next/link';
import type { PublicEventDetail } from '@kamito/shared';
import { type Dictionary, format } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { formatInstantDate } from '../../lib/format-date-time';
import { registrationCtaState } from '../account/registration-form-state';
import styles from './event-registration-cta.module.css';

/** Online registration entry on the event overview. Reads no session: the register page handles sign-in and `next`. */
export function EventRegistrationCta({ locale, event, now, copy }: { locale: Locale; event: PublicEventDetail; now: Date; copy: Dictionary['event']['registration'] }) {
  const state = registrationCtaState(event, now);
  if (state.kind === 'hidden') return null;
  return (
    <div className={styles.cta}>
      {state.kind === 'open' && <Link href={`/${locale}/account/register/${event.slug}`} className="btn-primary">{copy.cta}</Link>}
      {state.kind === 'not-yet-open' && <p className={styles.note}>{format(copy.opensOn, { date: formatInstantDate(state.at, locale, event.timezone) })}</p>}
      {state.kind === 'closed' && <p className={styles.note}>{copy.closed}</p>}
    </div>
  );
}
