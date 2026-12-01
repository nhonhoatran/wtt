import { REVALIDATE_SECRET_HEADER, publicCacheTags as tags, publicPlayerSlug } from '@kamito/shared';
import type { ContentWorld } from './content-fixture';
import { expect } from './fixtures';
import type { E2eWorldFile } from './world-file';

export interface UpcomingWorld {
  /** Player with one scheduled match today, and the display name shown on the page. */
  slug: string;
  name: string;
  matchId: string;
  eventName: string;
  /** Public player without any open match. */
  idleSlug: string;
  cleanup: () => Promise<void>;
}

/** Drops the cached player data, as the worker does after a start or a score save. */
export async function revalidatePlayer(slug: string): Promise<void> {
  const response = await fetch(`${process.env.E2E_SITE_URL}/api/revalidate`, {
    method: 'POST',
    headers: { [REVALIDATE_SECRET_HEADER]: process.env.REVALIDATE_SECRET!, 'content-type': 'application/json' },
    body: JSON.stringify({ tags: [tags.player(slug), tags.players()] }),
  });
  expect(response.status).toBe(200);
}

/**
 * A dedicated published event with its own three public players and one SCHEDULED match today (A vs B); C has no match.
 * Shared seed rows are only read (event type, match format). Cleanup deletes whatever exists, so a half-built fixture is fine.
 */
export async function createUpcomingWorld(cms: ContentWorld, world: E2eWorldFile): Promise<UpcomingWorld> {
  const db = cms.db;
  const tag = `${cms.tag}-up`;
  const today = new Date().toISOString().slice(0, 10);
  const created = { eventId: '', playerIds: [] as string[] };
  const cleanup = async () => {
    if (created.eventId) {
      await db.match.deleteMany({ where: { eventId: created.eventId } });
      await db.entry.deleteMany({ where: { subEvent: { eventId: created.eventId } } });
      await db.event.deleteMany({ where: { id: created.eventId } });
    }
    await db.competitor.deleteMany({ where: { playerId: { in: created.playerIds } } });
    await db.player.deleteMany({ where: { id: { in: created.playerIds } } });
  };
  try {
    const source = await db.event.findUniqueOrThrow({ where: { slug: world.longEvent.slug } });
    const sourceMatch = await db.match.findFirstOrThrow({ where: { eventId: source.id }, include: { subEvent: true, round: true } });
    const eventName = `Giải kế tiếp ${tag}`;
    const event = await db.event.create({ data: {
      eventTypeId: source.eventTypeId, timezone: 'UTC', publishStatus: 'PUBLISHED', publishedAt: new Date(), slug: tag, name: eventName,
      startDate: new Date(Date.parse(today) - 86_400_000), endDate: new Date(Date.parse(today) + 86_400_000),
    } });
    created.eventId = event.id;
    const { subEvent } = sourceMatch;
    const sub = await db.subEvent.create({ data: {
      eventId: event.id, disciplineId: subEvent.disciplineId, categoryId: subEvent.categoryId, code: 'MS', name: 'Đơn nam', nameEn: 'Singles',
      format: subEvent.format, matchFormatId: subEvent.matchFormatId,
    } });
    const draw = await db.draw.create({ data: { subEventId: sub.id, kind: 'MAIN', status: 'PUBLISHED', size: 2, randomSeed: tag, publishedAt: new Date() } });
    const round = await db.round.create({ data: { drawId: draw.id, scopeKey: 'S1', number: 1, code: sourceMatch.round.code } });
    const entries: string[] = [];
    const slugs: string[] = [];
    for (const [index, letter] of ['A', 'B', 'C'].entries()) {
      const name = `Kế Tiếp ${letter} ${cms.tag.slice(-8)}`;
      const slug = `${tag}-${letter.toLowerCase()}`;
      const player = await db.player.create({ data: {
        code: `UP-${cms.tag.slice(-8)}-${index}`, slug, fullName: name, normalizedName: name.toLowerCase(), publicDisplayName: name,
        gender: 'MALE', countryCode: 'VIE', isPublicProfile: true, isActive: true,
      } });
      created.playerIds.push(player.id);
      slugs.push(slug);
      const competitor = await db.competitor.create({ data: { type: 'PLAYER', playerId: player.id, displayName: name } });
      if (letter !== 'C') entries.push((await db.entry.create({ data: { subEventId: sub.id, competitorId: competitor.id } })).id);
    }
    const match = await db.match.create({ data: {
      eventId: event.id, subEventId: sub.id, drawId: draw.id, roundId: round.id, orderInRound: 1, matchNo: 1,
      side1EntryId: entries[0], side2EntryId: entries[1], scheduledAt: new Date(`${today}T23:00:00Z`),
    } });
    const players = await db.player.findMany({ where: { id: { in: created.playerIds } }, select: { id: true, slug: true, fullName: true } });
    const byLetter = (letter: string) => players.find((p) => p.slug === `${tag}-${letter}`)!;
    await fetch(`${process.env.E2E_SITE_URL}/api/revalidate`, {
      method: 'POST',
      headers: { [REVALIDATE_SECRET_HEADER]: process.env.REVALIDATE_SECRET!, 'content-type': 'application/json' },
      body: JSON.stringify({ tags: [tags.players(), tags.events()] }),
    });
    return { slug: publicPlayerSlug(byLetter('a').id), name: byLetter('a').fullName, matchId: match.id, eventName, idleSlug: publicPlayerSlug(byLetter('c').id), cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
