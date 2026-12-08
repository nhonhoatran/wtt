import type { PrismaClient } from '@kamito/db';
import { entryChangeTags, isValidCacheTag, publicCacheTags, publicPlayerSlug, safeErrorSummary } from '@kamito/shared';
import type { CreatedEntities } from './commit-types.js';
import type { ImportDeps } from './import-deps.js';

export async function importRevalidateTags(prisma: PrismaClient, eventId: string, committed: CreatedEntities[]): Promise<string[]> {
  if (!committed.length) return [];
  const event = await prisma.event.findUnique({ where: { id: eventId }, select: { slug: true } });
  if (!event) return [];
  const entryIds = [...new Set(committed.map((item) => item.entryId))];
  const playerIds = [...new Set(committed.flatMap((item) => item.playerIds))];
  const [entries, players] = await Promise.all([
    prisma.entry.findMany({ where: { id: { in: entryIds } }, distinct: ['subEventId'], select: { subEvent: { select: { code: true } } } }),
    prisma.player.findMany({ where: { id: { in: playerIds } }, select: { id: true, slug: true } }),
  ]);
  const tags = entryChangeTags({
    eventSlug: event.slug,
    subEventCodes: entries.map((entry) => entry.subEvent.code),
    playerSlugs: players.flatMap((player) => [player.slug, publicPlayerSlug(player.id)]),
    includePlayersList: true,
  });
  return tags.filter(isValidCacheTag);
}

/** The import is already committed, so a failure here is only logged; the pages then refresh on their own TTL. */
export async function refreshPublicAfterImport(deps: ImportDeps, jobId: string, eventId: string, committed: CreatedEntities[]): Promise<void> {
  if (!deps.enqueueRevalidate) return;
  try {
    const tags = await importRevalidateTags(deps.prisma, eventId, committed);
    if (tags.length) await deps.enqueueRevalidate(tags);
  } catch (error) {
    deps.logger?.warn({ importJobId: jobId, err: safeErrorSummary(error) }, 'import revalidate enqueue failed, public pages refresh on their TTL');
  }
}

/** Tags of a player-only import: the players list and every touched profile page. New profiles are not public, but their slug tags are harmless. */
export function playerImportTags(written: Array<{ playerId: string; slug: string }>): string[] {
  if (!written.length) return [];
  const tags = [publicCacheTags.players(), publicCacheTags.playersList(), ...written.flatMap((item) => [publicCacheTags.player(item.slug), publicCacheTags.player(publicPlayerSlug(item.playerId))])];
  return [...new Set(tags)].filter(isValidCacheTag);
}

export async function refreshPublicAfterPlayerImport(deps: ImportDeps, jobId: string, written: Array<{ playerId: string; slug: string }>): Promise<void> {
  if (!deps.enqueueRevalidate) return;
  try {
    const tags = playerImportTags(written);
    if (tags.length) await deps.enqueueRevalidate(tags);
  } catch (error) {
    deps.logger?.warn({ importJobId: jobId, err: safeErrorSummary(error) }, 'import revalidate enqueue failed, public pages refresh on their TTL');
  }
}
