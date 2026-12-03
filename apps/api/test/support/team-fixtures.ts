import { randomUUID } from 'node:crypto';
import { createTeamCompetitor, type Prisma } from '@kamito/db';
import type { TeamTieFormatCode } from '@kamito/shared';
import type { AuthTestKit } from './auth-test-kit.js';
import { API } from './entries-fixtures.js';

type Db = AuthTestKit['prisma'];
type Gender = 'MALE' | 'FEMALE';

/** Private tier, event type, TEAM discipline, event and sub-event; nothing shared with other specs. */
export interface TeamWorld {
  tag: string;
  tierId: string;
  eventTypeId: string;
  disciplineId: string;
  eventId: string;
  subEventId: string;
  playerIds: string[];
}

export interface TeamSubEventOptions {
  genderRule?: 'MEN' | 'WOMEN' | 'MIXED' | 'OPEN';
  format?: 'KNOCKOUT' | 'GROUP_KNOCKOUT';
  published?: boolean;
}

export async function teamSubEvent(kit: AuthTestKit, formatCode: TeamTieFormatCode, options: TeamSubEventOptions = {}): Promise<TeamWorld> {
  const { prisma } = kit;
  const tag = randomUUID().slice(0, 8);
  const tier = await prisma.tier.create({ data: { code: `TT-${tag}`, name: `Team tier ${tag}`, colorHex: '#123456' } });
  const eventType = await prisma.eventType.create({ data: { code: `TE-${tag}`, name: `Team type ${tag}`, tierId: tier.id } });
  const discipline = await prisma.discipline.create({
    data: { code: `TM-${tag}`, name: `Đồng đội ${tag}`, competitorKind: 'TEAM', genderRule: options.genderRule ?? 'MEN' },
  });
  const event = await prisma.event.create({
    data: {
      slug: `team-${tag}`,
      name: `Team event ${tag}`,
      eventTypeId: eventType.id,
      startDate: new Date('2099-05-01T00:00:00Z'),
      endDate: new Date('2099-05-02T00:00:00Z'),
      timezone: 'Asia/Ho_Chi_Minh',
      publishStatus: options.published === false ? 'DRAFT' : 'PUBLISHED',
    },
  });
  const matchFormat = await prisma.matchFormat.findFirstOrThrow();
  const subEvent = await prisma.subEvent.create({
    data: { eventId: event.id, disciplineId: discipline.id, code: discipline.code, format: options.format ?? 'KNOCKOUT', matchFormatId: matchFormat.id, teamFormat: formatCode },
  });
  return { tag, tierId: tier.id, eventTypeId: eventType.id, disciplineId: discipline.id, eventId: event.id, subEventId: subEvent.id, playerIds: [] };
}

/** `count` new players owned by the world (cleaned up with it). */
export async function createTeamPlayers(kit: AuthTestKit, world: TeamWorld, count: number, gender: Gender = 'MALE'): Promise<string[]> {
  const base = world.playerIds.length;
  const players = Array.from({ length: count }, (_, i) => {
    const n = base + i;
    const fullName = `Team Player ${world.tag} ${String(n).padStart(3, '0')}`;
    return { id: randomUUID(), code: `TP${world.tag}${n}`, slug: `tp-${world.tag}-${n}`, fullName, normalizedName: fullName.toLowerCase(), gender, countryCode: 'VN' };
  });
  await kit.prisma.player.createMany({ data: players });
  world.playerIds.push(...players.map((p) => p.id));
  return players.map((p) => p.id);
}

/** Team + members + TEAM competitor + confirmed entry, in one transaction. */
export async function createTeamEntry(prisma: Db, subEventId: string, name: string, playerIds: string[]) {
  return prisma.$transaction(async (tx) => {
    const team = await tx.team.create({
      data: { slug: `team-${randomUUID().slice(0, 12)}`, name, members: { create: playerIds.map((playerId) => ({ playerId })) } },
    });
    const competitor = await createTeamCompetitor(tx, team.id, name);
    const entry = await tx.entry.create({ data: { subEventId, competitorId: competitor.id } });
    return { teamId: team.id, competitorId: competitor.id, entryId: entry.id };
  });
}

/** Two teams of `size` players in a published knockout of 2: returns the tie (the draw's only match). */
export async function teamTie(kit: AuthTestKit, cookie: string, world: TeamWorld, size = 3) {
  const teams = [];
  for (const name of [`Đội A ${world.tag}`, `Đội B ${world.tag}`]) {
    teams.push(await createTeamEntry(kit.prisma, world.subEventId, name, await createTeamPlayers(kit, world, size)));
  }
  const created = await kit.write('post', `${API}/sub-events/${world.subEventId}/draws`, cookie, { kind: 'MAIN' });
  if (created.status !== 201) throw new Error(`draw create failed: ${created.status} ${JSON.stringify(created.body)}`);
  const published = await kit.write('post', `${API}/draws/${created.body.data.id}/publish`, cookie, { expectedVersion: created.body.data.version });
  if (published.status !== 200) throw new Error(`draw publish failed: ${published.status} ${JSON.stringify(published.body)}`);
  const match = await kit.prisma.match.findFirstOrThrow({ where: { drawId: created.body.data.id as string } });
  return { match, drawId: created.body.data.id as string, teams };
}

/** One side's line-up rows: slot -> player id. */
export async function seedLineup(prisma: Db, matchId: string, side: 1 | 2, slots: Record<string, string>): Promise<void> {
  await prisma.teamTieLineup.createMany({ data: Object.entries(slots).map(([slot, playerId]) => ({ matchId, side, slot, playerId })) });
}

export function seedRubber(prisma: Db, matchId: string, number: number, data: Omit<Prisma.TeamRubberUncheckedCreateInput, 'matchId' | 'number'> = {}) {
  return prisma.teamRubber.create({ data: { ...data, matchId, number } });
}

/** Draws/matches (cascading line-ups and rubbers), entries, competitors, teams, players, then the catalog rows. */
export async function cleanupTeamWorlds(kit: AuthTestKit, worlds: TeamWorld[]): Promise<void> {
  const { prisma } = kit;
  const eventIds = worlds.map((w) => w.eventId);
  const playerIds = worlds.flatMap((w) => w.playerIds);
  const matchIds = (await prisma.match.findMany({ where: { eventId: { in: eventIds } }, select: { id: true } })).map((m) => m.id);
  const drawIds = (await prisma.draw.findMany({ where: { subEvent: { eventId: { in: eventIds } } }, select: { id: true } })).map((d) => d.id);
  await prisma.auditLog.deleteMany({ where: { entityId: { in: [...matchIds, ...drawIds] } } });
  await prisma.draw.deleteMany({ where: { id: { in: drawIds } } });
  await prisma.eventMatchCounter.deleteMany({ where: { eventId: { in: eventIds } } });
  const teams = await prisma.team.findMany({
    where: { OR: [{ members: { some: { playerId: { in: playerIds } } } }, { competitor: { entries: { some: { subEvent: { eventId: { in: eventIds } } } } } }] },
    select: { id: true },
  });
  const teamIds = teams.map((t) => t.id);
  await prisma.entry.deleteMany({ where: { subEvent: { eventId: { in: eventIds } } } });
  await prisma.competitor.deleteMany({ where: { OR: [{ teamId: { in: teamIds } }, { playerId: { in: playerIds } }] } });
  await prisma.team.deleteMany({ where: { id: { in: teamIds } } });
  await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  await prisma.player.deleteMany({ where: { id: { in: playerIds } } });
  await prisma.discipline.deleteMany({ where: { id: { in: worlds.map((w) => w.disciplineId) } } });
  await prisma.eventType.deleteMany({ where: { id: { in: worlds.map((w) => w.eventTypeId) } } });
  await prisma.tier.deleteMany({ where: { id: { in: worlds.map((w) => w.tierId) } } });
}
