import type { Prisma } from '@kamito/db';
import { loadPlayerIdsOfEntries, profileSlugs } from '../revalidation/public-tag-context.js';
import type { ScheduleTagContext } from '../revalidation/cache-tags.js';

type Db = Pick<Prisma.TransactionClient, 'event' | 'match' | 'subEvent' | 'entry' | 'player'>;

/**
 * Public identifiers behind a schedule change: the event slug, the sub-event codes of the matches whose slot or time moved,
 * and the slugs (both forms) of the players on those matches, because player pages show each match's time and table.
 * Entries are resolved in bulk, so the statement count does not grow with the number of matches.
 */
export async function loadScheduleTagContext(db: Db, eventId: string, matchNos: number[]): Promise<ScheduleTagContext> {
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { slug: true } });
  const rows = matchNos.length
    ? await db.match.findMany({ where: { eventId, matchNo: { in: matchNos } }, select: { side1EntryId: true, side2EntryId: true, subEvent: { select: { code: true } } } })
    : [];
  const entryIds = [...new Set(rows.flatMap((row) => [row.side1EntryId, row.side2EntryId]).filter((id): id is string => Boolean(id)))];
  const playerIds = entryIds.length ? await loadPlayerIdsOfEntries(db, entryIds) : [];
  const players = playerIds.length ? await db.player.findMany({ where: { id: { in: playerIds } }, select: { id: true, slug: true } }) : [];
  return {
    eventSlug: event.slug,
    matchNos,
    subEventCodes: [...new Set(rows.map((r) => r.subEvent.code))],
    playerSlugs: players.flatMap(profileSlugs),
  };
}
