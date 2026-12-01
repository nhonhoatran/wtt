import { REVALIDATE_SECRET_HEADER, publicCacheTags as tags } from '@kamito/shared';
import type { ContentWorld } from './content-fixture';
import { expect } from './fixtures';
import type { E2eWorldFile } from './world-file';

export const BOARD_TABLES = 8;
const MATCHES_PER_TABLE = 3;

export interface BoardWorld {
  slug: string;
  completedSlug: string;
  /** Match 1 on table T1: the one the tests start and score. */
  liveId: string;
  liveNo: number;
  cleanup: () => Promise<void>;
}

/** Drops cached public data of the event, as the worker does after a save. */
export async function revalidateEvent(slug: string, matchNos: number[], siteUrl = process.env.E2E_SITE_URL!): Promise<void> {
  const response = await fetch(`${siteUrl}/api/revalidate`, {
    method: 'POST',
    headers: { [REVALIDATE_SECRET_HEADER]: process.env.REVALIDATE_SECRET!, 'content-type': 'application/json' },
    body: JSON.stringify({ tags: [tags.event(slug), tags.schedule(slug), tags.players(), tags.resultsStrip(), ...matchNos.map((n) => tags.match(slug, n))] }),
  });
  expect(response.status).toBe(200);
}

/**
 * A dedicated ONGOING event (own draw, one session today, 8 tables x 3 open matches) plus a COMPLETED one.
 * Nothing of the shared world is changed; entries of the long event are only read, to show real names.
 * Cleanup deletes whatever exists, so it also works after a half-built fixture.
 */
export async function createBoardWorld(cms: ContentWorld, world: E2eWorldFile): Promise<BoardWorld> {
  const db = cms.db;
  const slug = `${cms.tag}-live`;
  const completedSlug = `${cms.tag}-done`;
  const today = new Date().toISOString().slice(0, 10);
  const day = (offset: number) => new Date(Date.parse(today) + offset * 86_400_000);
  const ids: { venueId?: string; eventIds: string[] } = { eventIds: [] };
  const cleanup = async () => {
    for (const eventId of ids.eventIds) {
      await db.match.deleteMany({ where: { eventId } });
      await db.eventSession.deleteMany({ where: { eventId } });
      await db.event.deleteMany({ where: { id: eventId } });
    }
    if (ids.venueId) await db.venue.deleteMany({ where: { id: ids.venueId } });
    await revalidateEvent(slug, []).catch(() => undefined);
  };
  try {
    const source = await db.event.findUniqueOrThrow({ where: { slug: world.longEvent.slug } });
    const sourceMatch = await db.match.findFirstOrThrow({ where: { eventId: source.id }, include: { subEvent: true, round: true } });
    const entries = await db.entry.findMany({ where: { subEventId: sourceMatch.subEventId }, take: 2, orderBy: { id: 'asc' } });
    const base = { eventTypeId: source.eventTypeId, timezone: 'UTC', publishStatus: 'PUBLISHED' as const, publishedAt: new Date() };
    const event = await db.event.create({ data: { ...base, slug, name: `Giải trực tiếp ${cms.tag}`, startDate: day(-1), endDate: day(1) } });
    ids.eventIds.push(event.id);
    const completed = await db.event.create({ data: { ...base, slug: completedSlug, name: `Giải đã xong ${cms.tag}`, startDate: new Date('2020-01-01'), endDate: new Date('2020-01-02') } });
    ids.eventIds.push(completed.id);
    const { subEvent } = sourceMatch;
    const sub = await db.subEvent.create({ data: {
      eventId: event.id, disciplineId: subEvent.disciplineId, categoryId: subEvent.categoryId, code: 'MS', name: 'Đơn nam', nameEn: 'Singles',
      format: subEvent.format, matchFormatId: subEvent.matchFormatId,
    } });
    const draw = await db.draw.create({ data: { subEventId: sub.id, kind: 'MAIN', status: 'PUBLISHED', size: 32, randomSeed: cms.tag, publishedAt: new Date() } });
    const round = await db.round.create({ data: { drawId: draw.id, scopeKey: 'S1', number: 1, code: sourceMatch.round.code } });
    const venue = await db.venue.create({
      data: { name: `Board venue ${cms.tag}`, tables: { create: Array.from({ length: BOARD_TABLES }, (_, order) => ({ code: `T${order + 1}`, order })) } },
      include: { tables: { orderBy: { order: 'asc' } } },
    });
    ids.venueId = venue.id;
    const session = await db.eventSession.create({ data: {
      eventId: event.id, venueId: venue.id, code: 'S01', name: 'Buổi sáng', nameEn: 'Morning session', date: new Date(today), startTime: new Date(`${today}T00:00:00Z`),
      tables: { create: venue.tables.map((table, order) => ({ tableId: table.id, order })) },
    } });
    let matchNo = 0;
    for (const [tableIndex, table] of venue.tables.entries()) {
      for (let order = 1; order <= MATCHES_PER_TABLE; order++) {
        matchNo += 1;
        await db.match.create({ data: {
          eventId: event.id, subEventId: sub.id, drawId: draw.id, roundId: round.id, orderInRound: matchNo, matchNo,
          side1EntryId: entries[0]?.id, side2EntryId: entries[1]?.id, sessionId: session.id, tableId: table.id, orderInSession: order,
          scheduledAt: new Date(`${today}T${String(1 + tableIndex % 4 + order).padStart(2, '0')}:00:00Z`),
        } });
      }
    }
    const first = await db.match.findFirstOrThrow({ where: { eventId: event.id, matchNo: 1 } });
    await revalidateEvent(slug, []);
    return { slug, completedSlug, liveId: first.id, liveNo: 1, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
