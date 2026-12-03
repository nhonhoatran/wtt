import type { PublicTeamPage } from '@kamito/shared';
import type { Locale } from '../../i18n/locales';
import { pickLocalized } from '../../i18n/pick-localized';
import playerStyles from '../players/players.module.css';

/** "{team} · {sub-event}" as the tab's section title, then the team's club when it has one. */
export function TeamHeader({ page, locale }: { page: PublicTeamPage; locale: Locale }) {
  return (
    <>
      <h2 className="section-title">
        {pickLocalized(locale, page.team.name, page.team.nameEn)} · {pickLocalized(locale, page.subEvent.name, page.subEvent.nameEn)}
      </h2>
      {page.team.club && <p className={playerStyles.muted}>{page.team.club}</p>}
    </>
  );
}
