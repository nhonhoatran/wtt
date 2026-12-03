import type { PublicSide } from '@kamito/shared';
import type { Locale } from '../../i18n/locales';
import { pickLocalized } from '../../i18n/pick-localized';

/** A team side is named by its team (its members are on the team page); players and pairs by their players. */
export const sideName = (locale: Locale, side: PublicSide | null): string => {
  if (!side) return '';
  if (side.team) return pickLocalized(locale, side.team.name, side.team.nameEn);
  return side.players.map((p) => pickLocalized(locale, p.name, p.nameEn)).join(' / ');
};

export const sideClubs = (side: PublicSide | null): string => {
  if (!side) return '';
  if (side.team) return side.team.club ?? '';
  return [...new Set(side.players.map((p) => p.club).filter(Boolean))].join(' / ');
};
