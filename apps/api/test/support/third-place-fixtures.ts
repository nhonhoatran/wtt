import type { Match } from '@kamito/db';
import type { Response } from 'supertest';
import type { AuthTestKit } from './auth-test-kit.js';
import { API } from './entries-fixtures.js';
import { MatchApi } from './match-flow-helpers.js';
import { addEntries, addRules, cleanupRankingWorld, createRankingWorld, type RankingWorld } from './ranking-test-kit.js';

export const POINTS_RULES = [
  { stageCode: 'W', points: 1000 },
  { stageCode: 'F', points: 700 },
  { stageCode: 'SF', points: 400 },
  { stageCode: 'QF', points: 200 },
];

/** A published 8-entry KNOCKOUT with "Có trận tranh hạng Ba" on: rounds QF, SF, F and 3P, entries in `entryIds`. */
export class ThirdPlaceWorld {
  readonly api: MatchApi;
  sessionId: string | null = null;
  venueId: string | null = null;

  constructor(
    private readonly kit: AuthTestKit,
    private readonly cookie: string,
    readonly w: RankingWorld,
    readonly drawId: string,
    readonly entryIds: string[],
  ) {
    this.api = new MatchApi(kit, cookie);
  }

  /** Matches of one round code in bracket order. */
  matches(code: string): Promise<Match[]> {
    return this.kit.prisma.match.findMany({ where: { drawId: this.drawId, round: { code } }, orderBy: { orderInRound: 'asc' } });
  }

  async only(code: string) {
    return (await this.matches(code))[0]!;
  }

  db(id: string): Promise<Match> {
    return this.kit.prisma.match.findUniqueOrThrow({ where: { id } });
  }

  /** Confirms a straight win for `side`; fails loudly with the API error body. */
  async win(id: string, side: 1 | 2 = 1): Promise<Response> {
    const res = await this.api.win(id, side);
    if (res.status !== 200) throw new Error(`confirm ${id} -> ${res.status} ${JSON.stringify(res.body)}`);
    return res;
  }

  /** The entry that lost a played match. */
  async loserOf(id: string) {
    const m = await this.db(id);
    return (m.winnerSide === 1 ? m.side2EntryId : m.side1EntryId) as string;
  }

  /** Plays all four quarterfinals with side 1 winning. */
  async playQuarterfinals() {
    for (const m of await this.matches('QF')) await this.win(m.id, 1);
  }

  /** Marks the entry withdrawn and removes it from the bracket through the admin API. */
  async withdraw(entryId: string): Promise<Response> {
    await this.kit.prisma.entry.update({ where: { id: entryId }, data: { status: 'WITHDRAWN' } });
    const draw = await this.kit.prisma.draw.findUniqueOrThrow({ where: { id: this.drawId } });
    return this.api.post(`/draws/${this.drawId}/withdraw-entry`, { entryId, reason: 'withdrawn', expectedVersion: draw.version });
  }

  /** Venue with three tables and one bounded session, for the automatic schedule. */
  async addSession() {
    const venue = await this.kit.prisma.venue.create({ data: { name: `Venue ${this.w.tag}`, tables: { create: ['T1', 'T2', 'T3'].map((code, order) => ({ code, order })) } }, include: { tables: true } });
    await this.kit.prisma.event.update({ where: { id: this.w.eventId }, data: { venueId: venue.id } });
    this.venueId = venue.id;
    const body = { code: 'S1', date: '2099-05-01', startTime: '08:00', endTime: '18:00', venueId: venue.id, tableIds: venue.tables.map((t) => t.id) };
    const created = await this.kit.write('post', `${API}/events/${this.w.eventId}/sessions`, this.cookie, body).expect(201);
    this.sessionId = created.body.data.id as string;
    return this.sessionId;
  }
}

export class ThirdPlaceKit {
  private readonly worlds: ThirdPlaceWorld[] = [];

  constructor(
    private readonly kit: AuthTestKit,
    private readonly cookie: string,
  ) {}

  async create(): Promise<ThirdPlaceWorld> {
    const { prisma } = this.kit;
    const w = await createRankingWorld(this.kit);
    await addRules(this.kit, w, POINTS_RULES);
    await prisma.event.update({ where: { id: w.eventId }, data: { publishStatus: 'PUBLISHED' } });
    await prisma.subEvent.update({ where: { id: w.subEventId }, data: { hasThirdPlaceMatch: true } });
    const { entryIds } = await addEntries(this.kit, w, 8);
    const created = await this.kit.write('post', `${API}/sub-events/${w.subEventId}/draws`, this.cookie, { kind: 'MAIN' }).expect(201);
    await this.kit.write('post', `${API}/draws/${created.body.data.id}/publish`, this.cookie, { expectedVersion: created.body.data.version }).expect(200);
    const world = new ThirdPlaceWorld(this.kit, this.cookie, w, created.body.data.id as string, entryIds);
    this.worlds.push(world);
    return world;
  }

  async cleanup() {
    const { prisma } = this.kit;
    for (const world of this.worlds) {
      const matchIds = (await prisma.match.findMany({ where: { eventId: world.w.eventId }, select: { id: true } })).map((m) => m.id);
      await prisma.auditLog.deleteMany({ where: { entityId: { in: [...matchIds, world.drawId] } } });
      await prisma.draw.deleteMany({ where: { id: world.drawId } });
      await prisma.eventSession.deleteMany({ where: { eventId: world.w.eventId } });
      await prisma.eventMatchCounter.deleteMany({ where: { eventId: world.w.eventId } });
      await cleanupRankingWorld(this.kit, [world.w]);
      if (world.venueId) await prisma.venue.deleteMany({ where: { id: world.venueId } });
    }
  }
}
