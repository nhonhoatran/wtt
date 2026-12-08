import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { PillNav } from '../common/pill-nav';

/** Players / units views of one list as plain links; callers render it only when the list has a unit table. */
export function RankingViewSwitch({ listCode, current, locale, t }: { listCode: string; current: 'players' | 'units'; locale: Locale; t: Dictionary['rankings'] }) {
  const base = `/${locale}/rankings/${encodeURIComponent(listCode)}`;
  return (
    <PillNav
      label={t.views.label}
      items={[
        { href: base, label: t.views.players, current: current === 'players' },
        { href: `${base}/units`, label: t.views.units, current: current === 'units' },
      ]}
    />
  );
}
