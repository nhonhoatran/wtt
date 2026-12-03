import type { Match } from '@kamito/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { publicGet } from './support/public-api-kit.js';
import { cleanupTeamWorlds, seedRubber, type TeamWorld } from './support/team-fixtures.js';
import { publicTeamWorld, publishTeamDraw, seedBothLineups, type TeamRow } from './support/public-team-world.js';

const NAMES = ['Delta', 'alpha', 'Charlie', 'bravo'];

describe('public team tie guards, entry order and team search (real Postgres)', () => {
  let kit: AuthTestKit;
  let secret: string;
  const worlds: TeamWorld[] = [];
  let ko: { slug: string; code: string; tag: string; teams: TeamRow[]; semis: Match[] };

  const data = async (path: string) => (await publicGet(kit, secret, `events/${ko.slug}/${path}`).expect(200)).body.data;
  const teamOf = (entryId: string | null) => ko.teams.find((t) => t.entryId === entryId)!;
  const lineups = (tie: Match) => seedBothLineups(kit, tie, teamOf(tie.side1EntryId), teamOf(tie.side2EntryId));
  const players = (tie: { rubbers: { side1Players: unknown[]; side2Players: unknown[] }[] }) => tie.rubbers.flatMap((r) => [...r.side1Players, ...r.side2Players]);

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    secret = process.env.SSR_INTERNAL_SECRET!;
    const cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    const made = await publicTeamWorld(kit, worlds, {}, 4, (i, tag) => `${NAMES[i]} ${tag}`);
    const drawId = await publishTeamDraw(kit, cookie, made.w.subEventId, 'MAIN');
    const matches = await kit.prisma.match.findMany({ where: { drawId }, orderBy: { matchNo: 'asc' } });
    ko = { slug: made.slug, code: made.code, tag: made.w.tag, teams: made.teams, semis: matches.filter((m) => m.side1EntryId && m.side2EntryId) };
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    await cleanupTeamWorlds(kit, worlds);
    await kit.close();
  }, 120_000);

  it('a tie decided without play (walkover) keeps line-ups and rubber players hidden', async () => {
    const tie = ko.semis[0]!;
    await lineups(tie);
    for (const number of [1, 2, 3, 4, 5]) await seedRubber(kit.prisma, tie.id, number);
    await kit.prisma.match.update({ where: { id: tie.id }, data: { status: 'OFFICIAL', resultType: 'WALKOVER', winnerSide: 1 } });
    const detail = await data(`matches/${tie.matchNo}`);
    expect(detail.tie.lineups).toBeNull();
    expect(players(detail.tie)).toEqual([]);
    expect(detail.tie.rubbers.map((r: { state: string }) => r.state)).toEqual(Array(5).fill('NOT_PLAYED'));
  });

  it('a LIVE tie with no rubber started yet keeps line-ups hidden', async () => {
    const tie = ko.semis[1]!;
    await lineups(tie);
    await kit.prisma.match.update({ where: { id: tie.id }, data: { status: 'LIVE', startedAt: new Date() } });
    const detail = await data(`matches/${tie.matchNo}`);
    expect(detail.tie.lineups).toBeNull();
    expect(players(detail.tie)).toEqual([]);
  });

  it('once a rubber starts, a line-up player no longer on the side\'s team is dropped', async () => {
    const tie = ko.semis[1]!;
    await seedRubber(kit.prisma, tie.id, 1, { status: 'LIVE', games: [] });
    const two = teamOf(tie.side2EntryId);
    await kit.prisma.teamMember.delete({ where: { teamId_playerId: { teamId: two.teamId, playerId: two.playerIds[1]! } } });
    const detail = await data(`matches/${tie.matchNo}`);
    expect(detail.tie.lineups.side1.map((l: { slot: string }) => l.slot)).toEqual(['A', 'B', 'C']);
    expect(detail.tie.lineups.side2.map((l: { slot: string }) => l.slot)).toEqual(['X', 'Z']);
    const [r1, r2] = detail.tie.rubbers;
    expect(r1.side2Players).toHaveLength(1);
    expect(r2.side1Players).toHaveLength(1);
    expect(r2.side2Players).toEqual([]);
  });

  it('entries list teams by name, case-insensitively', async () => {
    const { items } = await data(`entries/${ko.code}`);
    expect(items.map((s: { team: { name: string } }) => s.team.name)).toEqual(['alpha', 'bravo', 'Charlie', 'Delta'].map((n) => `${n} ${ko.tag}`));
  });

  it('match search finds a tie by team name (any case), not by a member name', async () => {
    const tie = ko.semis[1]!;
    const team = teamOf(tie.side1EntryId);
    const search = async (q: string) => (await data(`matches?state=live&q=${encodeURIComponent(q)}`)).items.map((m: { matchNo: number }) => m.matchNo);
    expect(await search(team.name.toUpperCase())).toEqual([tie.matchNo]);
    const member = await kit.prisma.player.findUniqueOrThrow({ where: { id: team.playerIds[0]! } });
    expect(await search(member.fullName)).toEqual([]);
  });
});
