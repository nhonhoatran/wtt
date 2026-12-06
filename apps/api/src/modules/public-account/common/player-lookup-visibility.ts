import type { Prisma } from '@kamito/db';
import { publicScope } from '../../public-scope/public-scope.js';

const confirmedInPublicEvent = {
  status: publicScope.entry.status,
  subEvent: { event: publicScope.events },
} satisfies Prisma.EntryWhereInput;

/**
 * Not the public-profile rule (PUBLIC_PROFILE_WHERE in public-scope/public-player-privacy.ts): this one is wider on purpose.
 * Players a visitor may find: active, not merged, and already public somewhere
 * (public profile, or a confirmed entry in a published, non-cancelled event, alone or as half of a pair).
 * Compose with a `normalizedPublicName` filter only: searching legal names would reveal alias to legal-name links.
 */
export const lookupVisiblePlayerWhere = (): Prisma.PlayerWhereInput => ({
  isActive: true,
  mergedIntoId: null,
  OR: [
    { isPublicProfile: true },
    { competitor: { is: { entries: { some: confirmedInPublicEvent } } } },
    { pairsAsA: { some: { competitor: { is: { entries: { some: confirmedInPublicEvent } } } } } },
    { pairsAsB: { some: { competitor: { is: { entries: { some: confirmedInPublicEvent } } } } } },
  ],
});
