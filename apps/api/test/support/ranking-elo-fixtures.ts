import { randomUUID } from 'node:crypto';
import type { AuthTestKit } from './auth-test-kit.js';
import { addEntries, cleanupRankingWorld, createRankingWorld, type RankingWorld, type WorldOptions } from './ranking-test-kit.js';

export const ELO_AS_OF = '2099-12-31';

export interface EloEvent {
  eventId: string;
  subEventId: string;
  drawId: string;
  roundId: string;
  entryByPlayer: Map<string, string>;
  nextMatchNo: number;
}

export interface EloWorld {
  w: RankingWorld;
  /** Singles players, one entry per event. */
  playerIds: string[];
  events: EloEvent[];
  extraEventIds: string[];
}

async function openEvent(kit: AuthTestKit, eventId: string, subEventId: string, entryByPlayer: Map<string, string>): Promise<EloEvent> {
  const draw = await kit.prisma.draw.create({ data: { subEventId, kind: 'MAIN', status: 'PUBLISHED', randomSeed: 'elo-test' } });
  const round = await kit.prisma.round.create({ data: { drawId: draw.id, scopeKey: 'S1', number: 1, code: 'F' } });
  return { eventId, subEventId, drawId: draw.id, roundId: round.id, entryByPlayer, nextMatchNo: 1 };
}

/** A ranking world plus a draw/round for its first event and `players` singles entries. */
export async function createEloWorld(kit: AuthTestKit, players: number, options: WorldOptions = {}): Promise<EloWorld> {
  const w = await createRankingWorld(kit, options);
  const { entryIds, playersByEntry } = await addEntries(kit, w, players);
  const playerIds = playersByEntry.map((p) => p[0]!);
  const first = await openEvent(kit, w.eventId, w.subEventId, new Map(playerIds.map((id, i) => [id, entryIds[i]!])));
  return { w, playerIds, events: [first], extraEventIds: [] };
}

/** Another event of the same private event type whose sub-event feeds the same list, with an entry for every player. */
export async function addEloEvent(kit: AuthTestKit, world: EloWorld, dates: { startDate?: string; endDate: string; isCancelled?: boolean }): Promise<EloEvent> {
  const { prisma } = kit;
  const tag = randomUUID().slice(0, 8);
  const base = await prisma.subEvent.findUniqueOrThrow({ where: { id: world.w.subEventId } });
  const event = await prisma.event.create({
    data: {
      slug: `elo-${tag}`,
      name: `Elo event ${tag}`,
      eventTypeId: world.w.eventTypeId,
      startDate: new Date(`${dates.startDate ?? dates.endDate}T00:00:00Z`),
      endDate: new Date(`${dates.endDate}T00:00:00Z`),
      timezone: 'Asia/Ho_Chi_Minh',
      isCancelled: dates.isCancelled ?? false,
    },
  });
  const subEvent = await prisma.subEvent.create({
    data: { eventId: event.id, disciplineId: base.disciplineId, code: base.code, format: 'KNOCKOUT', matchFormatId: base.matchFormatId, rankingListId: world.w.listId },
  });
  const competitors = await prisma.competitor.findMany({ where: { playerId: { in: world.playerIds } }, select: { id: true, playerId: true } });
  const entryByPlayer = new Map<string, string>();
  for (const c of competitors) {
    const entry = await prisma.entry.create({ data: { subEventId: subEvent.id, competitorId: c.id } });
    entryByPlayer.set(c.playerId!, entry.id);
  }
  const opened = await openEvent(kit, event.id, subEvent.id, entryByPlayer);
  world.events.push(opened);
  world.extraEventIds.push(event.id);
  return opened;
}

export interface EloMatchSeed {
  p1: string;
  p2: string;
  winner?: 1 | 2 | null;
  resultType?: 'NORMAL' | 'WALKOVER' | 'RETIRED' | 'DISQUALIFIED' | 'BYE' | null;
  games?: [number, number];
  status?: 'OFFICIAL' | 'SCHEDULED';
  isVoided?: boolean;
}

export async function addEloMatch(kit: AuthTestKit, ev: EloEvent, seed: EloMatchSeed): Promise<string> {
  const match = await kit.prisma.match.create({ data: eloMatchData(ev, seed, ev.nextMatchNo++) });
  return match.id;
}

function eloMatchData(ev: EloEvent, seed: EloMatchSeed, matchNo: number) {
  return {
    eventId: ev.eventId,
    subEventId: ev.subEventId,
    drawId: ev.drawId,
    roundId: ev.roundId,
    orderInRound: matchNo,
    matchNo,
    side1EntryId: ev.entryByPlayer.get(seed.p1)!,
    side2EntryId: ev.entryByPlayer.get(seed.p2)!,
    status: seed.status ?? ('OFFICIAL' as const),
    resultType: seed.resultType === undefined ? ('NORMAL' as const) : seed.resultType,
    winnerSide: seed.winner === undefined ? 1 : seed.winner,
    games1: seed.games?.[0] ?? null,
    games2: seed.games?.[1] ?? null,
    isVoided: seed.isVoided ?? false,
  };
}

/** Bulk insert for the performance test. */
export async function addEloMatchesBulk(kit: AuthTestKit, ev: EloEvent, seeds: EloMatchSeed[]): Promise<void> {
  await kit.prisma.match.createMany({ data: seeds.map((seed) => eloMatchData(ev, seed, ev.nextMatchNo++)) });
}

export async function cleanupEloWorld(kit: AuthTestKit, world: EloWorld): Promise<void> {
  const { prisma } = kit;
  if (world.extraEventIds.length) {
    await prisma.match.deleteMany({ where: { eventId: { in: world.extraEventIds } } });
    await prisma.draw.deleteMany({ where: { subEvent: { eventId: { in: world.extraEventIds } } } });
    await prisma.entry.deleteMany({ where: { subEvent: { eventId: { in: world.extraEventIds } } } });
    await prisma.event.deleteMany({ where: { id: { in: world.extraEventIds } } });
  }
  await prisma.match.deleteMany({ where: { eventId: world.w.eventId } });
  await cleanupRankingWorld(kit, [world.w]);
}
