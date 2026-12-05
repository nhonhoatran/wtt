import type { PublicEventDetail, PublicMatchCard } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { SectionHeading } from '../common/section-heading';
import { MatchCard } from './match-card';
import cardStyles from './match-card.module.css';

interface NowAndNextMatchesProps {
  event: PublicEventDetail;
  matches: PublicMatchCard[];
  locale: Locale;
  t: Dictionary;
  headingId: string;
  title: string;
  link: { href: string; label: string };
  /** Extra class on the list (the home page lays the cards out as a grid). */
  listClassName?: string;
  /** Extra class on the section (the home page wraps it in the page container). */
  className?: string;
}

/** Live matches first, then upcoming ones; the caller already cut the list to the display limit. */
export function NowAndNextMatches({ event, matches, locale, t, headingId, title, link, listClassName, className }: NowAndNextMatchesProps) {
  return (
    <section className={className} aria-labelledby={headingId}>
      <SectionHeading id={headingId} title={title} link={link} />
      <ul className={listClassName ? `${cardStyles.list} ${listClassName}` : cardStyles.list}>
        {matches.map((m) => (
          <li key={m.matchNo}>
            <MatchCard match={m} eventSlug={event.slug} locale={locale} timeZone={event.timezone} t={t} />
          </li>
        ))}
      </ul>
    </section>
  );
}
