import type { PublicPlayerResult } from '@kamito/shared';
import { PUBLIC_MATCH_CARD_SELECT, toPublicMatchCard, type PublicMatchCardRow } from '../public-competition/public-match.serializer.js';

export { publicPlayerSideWhere } from './public-player-results-where.js';

/** Match card plus the owning event and `officialAt`: the cross-event row of a player's results, upcoming list and account. */
export const PUBLIC_PLAYER_MATCH_SELECT = {
  ...PUBLIC_MATCH_CARD_SELECT,
  officialAt: true,
  event: { select: { slug: true, name: true, nameEn: true, timezone: true } },
} as const;

type PublicPlayerMatchRow = PublicMatchCardRow & {
  officialAt: Date | null;
  event: { slug: string; name: string; nameEn: string | null; timezone: string };
};

export function toPublicPlayerMatch(row: PublicPlayerMatchRow): PublicPlayerResult {
  return {
    ...toPublicMatchCard(row),
    event: { slug: row.event.slug, name: row.event.name, nameEn: row.event.nameEn, timezone: row.event.timezone },
    officialAt: row.officialAt?.toISOString() ?? null,
  };
}
