import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_SIDE_SELECT } from '../src/modules/public-competition/public-bracket.query.js';
import { toSide } from '../src/modules/public-competition/public-bracket.serializer.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { cleanupTeamWorlds, createTeamEntry, createTeamPlayers, seedLineup, seedRubber, teamSubEvent, teamTie, type TeamWorld } from './support/team-fixtures.js';

/** Prisma's message names the violated constraint, so each case pins the exact CHECK / FK. */
const violates = (constraint: string) => new RegExp(`constraint.*${constraint}|${constraint}.*constraint`, 'is');

describe('team events schema (real Postgres)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let world: TeamWorld;
  let tie: Awaited<ReturnType<typeof teamTie>>;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    world = await teamSubEvent(kit, 'FIVE_SINGLES');
    tie = await teamTie(kit, cookie, world, 3);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    if (world) await cleanupTeamWorlds(kit, [world]);
    await kit.close();
  }, 120_000);

  describe('Competitor_type_matches_reference', () => {
    it('a TEAM competitor needs a team and nothing else', async () => {
      const team = await kit.prisma.team.create({ data: { slug: `team-${randomUUID().slice(0, 12)}`, name: `Spare ${world.tag}` } });
      const [playerId] = await createTeamPlayers(kit, world, 1);
      const check = violates('Competitor_type_matches_reference');
      await expect(kit.prisma.competitor.create({ data: { type: 'TEAM', displayName: 'No team' } })).rejects.toThrow(check);
      await expect(kit.prisma.competitor.create({ data: { type: 'TEAM', teamId: team.id, playerId, displayName: 'Both' } })).rejects.toThrow(check);
      await expect(kit.prisma.competitor.create({ data: { type: 'PLAYER', playerId, teamId: team.id, displayName: 'Player with team' } })).rejects.toThrow(check);
      const ok = await kit.prisma.competitor.create({ data: { type: 'TEAM', teamId: team.id, displayName: team.name } });
      expect(ok).toMatchObject({ type: 'TEAM', teamId: team.id, playerId: null, pairId: null });
      await kit.prisma.competitor.delete({ where: { id: ok.id } });
      await kit.prisma.team.delete({ where: { id: team.id } });
    });

    it('singles competitors still work', async () => {
      const [playerId] = await createTeamPlayers(kit, world, 1);
      const row = await kit.prisma.competitor.create({ data: { type: 'PLAYER', playerId: playerId!, displayName: 'Solo' } });
      expect(row.teamId).toBeNull();
      await kit.prisma.competitor.delete({ where: { id: row.id } });
    });
  });

  describe('tie rows', () => {
    it('the tie is an ordinary match between the two team entries', () => {
      expect([tie.match.side1EntryId, tie.match.side2EntryId].sort()).toEqual(tie.teams.map((t) => t.entryId).sort());
    });

    it('line-up side must be 1 or 2, and one player per (tie, side, slot)', async () => {
      const members = await kit.prisma.teamMember.findMany({ where: { teamId: tie.teams[0]!.teamId }, orderBy: { playerId: 'asc' } });
      await seedLineup(kit.prisma, tie.match.id, 1, { A: members[0]!.playerId, B: members[1]!.playerId });
      await expect(seedLineup(kit.prisma, tie.match.id, 3 as 1 | 2, { A: members[0]!.playerId })).rejects.toThrow(violates('TeamTieLineup_side_check'));
      await expect(seedLineup(kit.prisma, tie.match.id, 1, { A: members[2]!.playerId })).rejects.toThrow();
      expect(await kit.prisma.teamTieLineup.count({ where: { matchId: tie.match.id } })).toBe(2);
    });

    it('rubbers are unique per (tie, number) and CHECK number and winner side', async () => {
      const first = await seedRubber(kit.prisma, tie.match.id, 1, { status: 'OFFICIAL', resultType: 'NORMAL', winnerSide: 1, games1: 3, games2: 0 });
      expect(first).toMatchObject({ status: 'OFFICIAL', games: [] });
      await expect(seedRubber(kit.prisma, tie.match.id, 1)).rejects.toThrow();
      await expect(seedRubber(kit.prisma, tie.match.id, 0)).rejects.toThrow(violates('TeamRubber_number_check'));
      await expect(seedRubber(kit.prisma, tie.match.id, 2, { winnerSide: 3 })).rejects.toThrow(violates('TeamRubber_winner_check'));
      await seedRubber(kit.prisma, tie.match.id, 2);
      expect(await kit.prisma.teamRubber.count({ where: { matchId: tie.match.id } })).toBe(2);
    });

    it('a player in a line-up or on a team cannot be deleted', async () => {
      // Not a member, so only the line-up FK can refuse the delete.
      const [outsider] = await createTeamPlayers(kit, world, 1);
      await seedLineup(kit.prisma, tie.match.id, 2, { X: outsider! });
      await expect(kit.prisma.player.delete({ where: { id: outsider! } })).rejects.toThrow(violates('TeamTieLineup_playerId_fkey'));
      expect(await kit.prisma.player.count({ where: { id: outsider! } })).toBe(1);
      const members = await kit.prisma.teamMember.findMany({ where: { teamId: tie.teams[1]!.teamId } });
      await expect(kit.prisma.player.delete({ where: { id: members[0]!.playerId } })).rejects.toThrow(violates('TeamMember_playerId_fkey'));
      expect(await kit.prisma.player.count({ where: { id: members[0]!.playerId } })).toBe(1);
    });

    it('deleting the tie cascades its line-up and rubbers', async () => {
      await kit.prisma.match.delete({ where: { id: tie.match.id } });
      expect(await kit.prisma.teamTieLineup.count({ where: { matchId: tie.match.id } })).toBe(0);
      expect(await kit.prisma.teamRubber.count({ where: { matchId: tie.match.id } })).toBe(0);
    });
  });

  describe('defaults', () => {
    it('group standings start with zero rubbers and the sub-event keeps its preset', async () => {
      const subEvent = await kit.prisma.subEvent.findUniqueOrThrow({ where: { id: world.subEventId } });
      expect(subEvent.teamFormat).toBe('FIVE_SINGLES');
      const columns = await kit.prisma.$queryRaw<{ column_name: string; column_default: string }[]>`
        SELECT column_name, column_default FROM information_schema.columns
        WHERE table_name = 'GroupStanding' AND column_name IN ('rubbersFor', 'rubbersAgainst') ORDER BY column_name`;
      expect(columns).toEqual([
        { column_name: 'rubbersAgainst', column_default: '0' },
        { column_name: 'rubbersFor', column_default: '0' },
      ]);
    });
  });

  describe('public side', () => {
    it('toSide names a team entry by its team, no players', async () => {
      const entry = await kit.prisma.entry.findUniqueOrThrow({ where: { id: tie.teams[0]!.entryId }, ...PUBLIC_SIDE_SELECT });
      expect(toSide(entry)).toEqual({
        seed: null,
        quota: null,
        players: [],
        team: { slug: expect.any(String), name: expect.stringMatching(/^Đội A /), nameEn: null, club: null },
      });
    });

    it('a team entry made by the fixture links team, competitor and entry', async () => {
      const [a, b] = await createTeamPlayers(kit, world, 2);
      const made = await createTeamEntry(kit.prisma, world.subEventId, `Đội C ${world.tag}`, [a!, b!]);
      const competitor = await kit.prisma.competitor.findUniqueOrThrow({ where: { id: made.competitorId }, include: { team: { include: { members: true } } } });
      expect(competitor).toMatchObject({ type: 'TEAM', displayName: `Đội C ${world.tag}`, playerId: null, pairId: null });
      expect(competitor.team?.members.map((m) => m.playerId).sort()).toEqual([a, b].sort());
    });
  });
});
