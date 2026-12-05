import type { PublicPlayerName } from '@kamito/shared';
import type { Locale } from '../../i18n/locales';
import { SidePlayers } from './side-players';

/** Public player names joined by " / ", each with its profile link when public; one place for rubbers, line-ups and rosters. */
export function PlayerNames({ players, locale }: { players: PublicPlayerName[]; locale: Locale }) {
  return <SidePlayers side={{ seed: null, quota: null, players, team: null }} locale={locale} />;
}
