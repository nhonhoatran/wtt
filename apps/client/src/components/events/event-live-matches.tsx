import type { PublicEventDetail, PublicMatchCard } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { NowAndNextMatches } from '../matches/now-and-next-matches';

/** Event overview variant of the live and upcoming section (the event shell already holds the layout). */
export function EventLiveMatches({ event, matches, locale, t }: { event: PublicEventDetail; matches: PublicMatchCard[]; locale: Locale; t: Dictionary }) {
  return (
    <NowAndNextMatches
      event={event}
      matches={matches}
      locale={locale}
      t={t}
      headingId="event-live-matches"
      title={t.event.overview.liveMatches}
      link={{ href: `/${locale}/events/${event.slug}/matches`, label: t.event.overview.allMatches }}
    />
  );
}
