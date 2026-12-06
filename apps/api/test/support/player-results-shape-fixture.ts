import { randomBytes } from 'node:crypto';
import type { AuthTestKit } from './auth-test-kit.js';
import { cleanupDraws } from './draw-play-helpers.js';
import { DrawFixtureKit } from './draw-fixtures.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './entries-fixtures.js';
import { cleanupPublicWorld, setupPublicWorld, type PublicWorld } from './public-api-kit.js';

export interface ResultsShapeWorld {
  world: PublicWorld;
  /** Second event, published draw, then cancelled. */
  cancelled: Fixtures;
  pivotId: string;
  extraPlayerIds: string[];
  pairCompetitorIds: string[];
  /** Matches given to the pivot player in the three roles (singles, pair A, pair B). */
  officialMatchIds: string[];
}

const hexId = (prefix: string) => `${prefix}-0000-4000-8000-${randomBytes(6).toString('hex')}`;

/**
 * One player in singles, as pair member A and as pair member B across a public event, an unpublished draw
 * and a cancelled event, with voided and non-official matches mixed in.
 */
export async function createResultsShapeWorld(kit: AuthTestKit, cookie: string): Promise<ResultsShapeWorld> {
  const world = await setupPublicWorld(kit, cookie);
  const pivotId = world.playerIds[0]!;
  // Ids at both ends of the UUID range, so the pivot is member B of one pair and member A of the other (playerAId < playerBId).
  const extraIds = [hexId('00000000'), hexId('ffffffff')];
  for (const [i, id] of extraIds.entries()) {
    await kit.prisma.player.create({ data: { id, code: `SHP-${world.tag}-${i}`, slug: `shp-${world.tag}-${i}`, fullName: `Shape ${world.tag} ${i}`, normalizedName: `shape ${world.tag} ${i}`, gender: 'MALE', countryCode: 'VIE', isPublicProfile: true } });
  }
  const pairs = [
    await kit.prisma.pair.create({ data: { playerAId: extraIds[0]!, playerBId: pivotId } }),
    await kit.prisma.pair.create({ data: { playerAId: pivotId, playerBId: extraIds[1]! } }),
  ];
  const pairCompetitors = await Promise.all(pairs.map((pair, i) => kit.prisma.competitor.create({ data: { type: 'PAIR', pairId: pair.id, displayName: `Shape pair ${i} ${world.tag}` } })));
  const msId = world.fx.subEvents.MS!;
  const pairEntries = await Promise.all(pairCompetitors.map((c) => kit.prisma.entry.create({ data: { subEventId: msId, competitorId: c.id, stage: 'MAIN' } })));
  const pivotEntry = await kit.prisma.entry.findFirstOrThrow({ where: { subEventId: world.fx.subEvents.WD!, competitor: { playerId: pivotId } } });
  const roles = [pivotEntry.id, pairEntries[0]!.id, pairEntries[1]!.id];

  const matches = await kit.prisma.match.findMany({
    where: { eventId: world.fx.eventId, side1EntryId: { not: null }, side2EntryId: { not: null } },
    orderBy: [{ drawId: 'asc' }, { matchNo: 'asc' }],
    select: { id: true, side1EntryId: true, side2EntryId: true },
  });
  const officialMatchIds: string[] = [];
  for (const [i, m] of matches.entries()) {
    // Re-point one side to a pivot role, rotating singles / pair A / pair B and the side itself.
    const entryId = roles[i % 3]!;
    const onSide1 = i % 2 === 0;
    const side1 = onSide1 ? entryId : m.side1EntryId;
    const side2 = onSide1 ? m.side2EntryId : entryId;
    if (side1 === side2) continue;
    const scheduled = i === 3;
    await kit.prisma.match.update({
      where: { id: m.id },
      data: {
        side1EntryId: side1,
        side2EntryId: side2,
        status: scheduled ? 'SCHEDULED' : 'OFFICIAL',
        resultType: scheduled ? null : 'NORMAL',
        winnerSide: scheduled ? null : (i % 4 < 2 ? 1 : 2),
        isVoided: i === 4,
        officialAt: scheduled ? null : new Date(Date.UTC(2099, 4, 1 + (i % 5), 8, i)),
      },
    });
    officialMatchIds.push(m.id);
  }

  const cancelled = await createEventFixtures(kit, cookie, ['MS']);
  const sub = cancelled.subEvents.MS!;
  const entries = new DrawFixtureKit(kit, cookie, cancelled);
  await entries.addEntries(sub, 0, 3);
  const pivotCompetitor = await kit.prisma.competitor.findFirstOrThrow({ where: { playerId: pivotId } });
  await kit.prisma.entry.create({ data: { subEventId: sub, competitorId: pivotCompetitor.id, stage: 'MAIN' } });
  const draw = (await kit.write('post', `${API}/sub-events/${sub}/draws`, cookie, { kind: 'MAIN' }).expect(201)).body.data;
  await kit.write('post', `${API}/draws/${draw.id}/publish`, cookie, { expectedVersion: draw.version }).expect(200);
  await kit.prisma.match.updateMany({
    where: { drawId: draw.id, side1EntryId: { not: null }, side2EntryId: { not: null } },
    data: { status: 'OFFICIAL', resultType: 'NORMAL', winnerSide: 1, officialAt: new Date(Date.UTC(2099, 4, 9)) },
  });
  await kit.prisma.event.update({ where: { id: cancelled.eventId }, data: { publishStatus: 'PUBLISHED', isCancelled: true } });
  return { world, cancelled, pivotId, extraPlayerIds: extraIds, pairCompetitorIds: pairCompetitors.map((c) => c.id), officialMatchIds };
}

export async function cleanupResultsShapeWorld(kit: AuthTestKit, w: ResultsShapeWorld | undefined): Promise<void> {
  if (!w) return;
  await cleanupDraws(kit, Object.values(w.cancelled.subEvents), w.cancelled.eventId);
  await cleanupDraws(kit, Object.values(w.world.fx.subEvents), w.world.fx.eventId);
  await kit.prisma.entry.deleteMany({ where: { competitorId: { in: w.pairCompetitorIds } } });
  const pairIds = (await kit.prisma.competitor.findMany({ where: { id: { in: w.pairCompetitorIds } }, select: { pairId: true } })).map((c) => c.pairId!);
  await kit.prisma.competitor.deleteMany({ where: { id: { in: w.pairCompetitorIds } } });
  await kit.prisma.pair.deleteMany({ where: { id: { in: pairIds } } });
  await kit.prisma.player.deleteMany({ where: { id: { in: w.extraPlayerIds } } });
  await cleanupFixtures(kit, w.cancelled);
  await cleanupPublicWorld(kit, w.world);
}
