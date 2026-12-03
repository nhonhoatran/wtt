import type { Match } from '@kamito/db';
import type { Response } from 'supertest';
import type { TeamTieFormatCode } from '@kamito/shared';
import type { AuthTestKit } from './auth-test-kit.js';
import { API } from './entries-fixtures.js';
import { straightWin } from './match-flow-helpers.js';
import { createTeamEntry, createTeamPlayers, teamSubEvent, type TeamSubEventOptions, type TeamWorld } from './team-fixtures.js';

/** Team-tie worlds and a thin client over the tie routes (line-up, rubbers), for the 32b specs. */
export interface TeamSide {
  entryId: string;
  teamId: string;
  playerIds: string[];
}

/** A team sub-event of `teamCount` teams of `size` players each (not drawn yet); the world joins `worlds` for cleanup. */
export async function teamDrawWorld(kit: AuthTestKit, worlds: TeamWorld[], code: TeamTieFormatCode, teamCount: number, size: number, options: TeamSubEventOptions = {}) {
  const w = await teamSubEvent(kit, code, options);
  worlds.push(w);
  const teams: TeamSide[] = [];
  for (let i = 0; i < teamCount; i++) {
    const playerIds = await createTeamPlayers(kit, w, size);
    const made = await createTeamEntry(kit.prisma, w.subEventId, `Team ${i} ${w.tag}`, playerIds);
    teams.push({ entryId: made.entryId, teamId: made.teamId, playerIds });
  }
  return { w, teams };
}

/** The two teams of a tie, as side 1 and side 2. */
export function sidesOf(tie: Pick<Match, 'side1EntryId' | 'side2EntryId'>, teams: TeamSide[]): [TeamSide, TeamSide] {
  const find = (entryId: string | null) => teams.find((t) => t.entryId === entryId)!;
  return [find(tie.side1EntryId), find(tie.side2EntryId)];
}

/** One venue table in one session (02:00-10:00 UTC) of the world's event; `matchIds` are scheduled on it an hour apart. Delete the venue after the world. */
export async function scheduleOnTable(kit: AuthTestKit, w: TeamWorld, matchIds: string[]) {
  const venue = await kit.prisma.venue.create({ data: { name: `Venue ${w.tag}`, tables: { create: [{ code: 'T1' }] } }, include: { tables: true } });
  const tableId = venue.tables[0]!.id;
  const session = await kit.prisma.eventSession.create({
    data: {
      eventId: w.eventId,
      venueId: venue.id,
      date: new Date('2099-05-01T00:00:00Z'),
      code: 'S01',
      startTime: new Date('1970-01-01T02:00:00Z'),
      endTime: new Date('1970-01-01T10:00:00Z'),
      tables: { create: [{ tableId, order: 0 }] },
    },
  });
  for (const [i, id] of matchIds.entries()) {
    await kit.prisma.match.update({ where: { id }, data: { sessionId: session.id, tableId, orderInSession: i + 1, scheduledAt: new Date(Date.UTC(2099, 4, 1, 2 + i)) } });
  }
  return { venueId: venue.id, sessionId: session.id, tableId };
}

type RubberBody ={ games?: { score1: number; score2: number }[]; resultType?: 'NORMAL' | 'RETIRED' | 'WALKOVER'; winnerSide?: 1 | 2 | null; confirm: boolean };

export class TieApi {
  constructor(
    private readonly kit: AuthTestKit,
    private readonly cookie: string,
  ) {}

  async version(id: string): Promise<number> {
    return (await this.kit.prisma.match.findUniqueOrThrow({ where: { id }, select: { version: true } })).version;
  }

  async detail(id: string) {
    return (await this.kit.get(`${API}/matches/${id}`, this.cookie).expect(200)).body.data;
  }

  async lineup(id: string, side: 1 | 2, slots: Record<string, string>, cookie = this.cookie): Promise<Response> {
    return this.kit.write('put', `${API}/matches/${id}/lineup`, cookie, { side, slots, expectedVersion: await this.version(id) });
  }

  async rubber(id: string, number: number, body: RubberBody, cookie = this.cookie): Promise<Response> {
    return this.kit.write('put', `${API}/matches/${id}/rubbers/${number}`, cookie, { games: [], ...body, expectedVersion: await this.version(id) });
  }

  /** Confirms rubber `number` as a straight win for `side` in the tie's format. */
  async winRubber(id: string, number: number, side: 1 | 2, cookie = this.cookie): Promise<Response> {
    const { format } = await this.detail(id);
    return this.rubber(id, number, { games: straightWin(format, side), confirm: true }, cookie);
  }

  /** Both line-ups in roster order: side 1 gets `slots1`, side 2 `slots2`. */
  async lineups(tie: Match, teams: TeamSide[], slots1 = ['A', 'B', 'C'], slots2 = ['X', 'Y', 'Z']) {
    const [one, two] = sidesOf(tie, teams);
    const map = (slots: string[], ids: string[]) => Object.fromEntries(slots.map((slot, i) => [slot, ids[i]!]));
    for (const [side, slots, team] of [[1, slots1, one], [2, slots2, two]] as const) {
      const res = await this.lineup(tie.id, side, map(slots, team.playerIds));
      if (res.status !== 200) throw new Error(`line-up failed: ${res.status} ${JSON.stringify(res.body)}`);
    }
  }

  /** Confirms rubbers `from`, `from + 1`, ... with the given winners. */
  async play(id: string, winners: (1 | 2)[], from = 1) {
    for (const [i, side] of winners.entries()) {
      const res = await this.winRubber(id, from + i, side);
      if (res.status !== 200) throw new Error(`rubber ${from + i} failed: ${res.status} ${JSON.stringify(res.body)}`);
    }
  }
}
