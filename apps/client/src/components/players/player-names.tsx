import type { PublicPlayerName } from '@kamito/shared';
import type { Locale } from '../../i18n/locales';
import { SidePlayers } from './side-players';

/** Public player names joined by " / " with profile links: the shared renderer for rubbers, line-ups and the team page roster table (other lists write plain names on purpose). */
export function PlayerNames({ players, locale }: { players: PublicPlayerName[]; locale: Locale }) {
  return <SidePlayers side={{ seed: null, quota: null, players, team: null }} locale={locale} />;
}
