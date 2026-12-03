import type { Match } from '@kamito/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { createScoringRule } from './support/group-test-helpers.js';
import { publicGet, sortedPaths } from './support/public-api-kit.js';
import { cleanupTeamWorlds, seedRubber, type TeamWorld } from './support/team-fixtures.js';
import { publicTeamWorld, publishTeamDraw, seedBothLineups, won, type TeamRow } from './support/public-team-world.js';

describe('public team events API (real Postgres)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let secret: string;
  const worlds: TeamWorld[] = [];
  let ruleId: string | undefined;
  let ko: { slug: string; code: string; teams: TeamRow[]; semis: Match[]; final: Match };
  let hidden: { id: string; legalName: string; displayName: string };

  const get = (path: string) => publicGet(kit, secret, path);
  const data = async (path: string) => (await get(path).expect(200)).body.data;
  const teamOf = (entryId: string | null) => ko.teams.find((t) => t.entryId === entryId)!;
  const world = (options: Parameters<typeof publicTeamWorld>[2], teamCount: number) => publicTeamWorld(kit, worlds, options, teamCount);
  const publishDraw = (subEventId: string, kind: 'MAIN' | 'GROUP') => publishTeamDraw(kit, cookie, subEventId, kind);
  const lineups = (tie: Match) => seedBothLineups(kit, tie, teamOf(tie.side1EntryId), teamOf(tie.side2EntryId));

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    secret = process.env.SSR_INTERNAL_SECRET!;
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    const made = await world({}, 4);
    const drawId = await publishDraw(made.w.subEventId, 'MAIN');
    const matches = await kit.prisma.match.findMany({ where: { drawId }, orderBy: { matchNo: 'asc' } });
    const semis = matches.filter((m) => m.side1EntryId && m.side2EntryId);
    ko = { slug: made.slug, code: made.code, teams: made.teams, semis, final: matches.find((m) => !m.side1EntryId)! };
    // Semi 0's side-1 player B keeps a private profile with a display name.
    const id = teamOf(semis[0]!.side1EntryId).playerIds[1]!;
    const player = await kit.prisma.player.update({ where: { id }, data: { isPublicProfile: false, publicDisplayName: `Shown ${made.w.tag}` } });
    hidden = { id, legalName: player.fullName, displayName: player.publicDisplayName! };
    await kit.prisma.team.update({ where: { id: teamOf(semis[0]!.side1EntryId).teamId }, data: { captainPlayerId: teamOf(semis[0]!.side1EntryId).playerIds[2]! } });
    await lineups(semis[0]!);
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    await cleanupTeamWorlds(kit, worlds);
    if (ruleId) await kit.prisma.groupScoringRule.deleteMany({ where: { id: ruleId } });
    await kit.close();
  }, 120_000);

  it('bracket and match cards name each team side, with no players', async () => {
    const bracket = await data(`events/${ko.slug}/draws/${ko.code}`);
    const first = bracket.sections[0].rounds[0].matches[0];
    const team = teamOf(ko.semis[0]!.side1EntryId);
    expect(first.side1).toEqual({ seed: null, quota: null, players: [], team: { slug: team.slug, name: team.name, nameEn: null, club: null } });
    const cards = (await data(`events/${ko.slug}/matches?state=upcoming`)).items;
    expect(cards.length).toBeGreaterThanOrEqual(2);
    for (const card of cards.filter((c: { side1: unknown }) => c.side1)) {
      expect(card.side1.players).toEqual([]);
      expect(card.side2.team.slug).toMatch(/^team-/);
    }
  });

  it('a SCHEDULED tie lists five SCHEDULED rubbers without players and hides the line-ups', async () => {
    const detail = await data(`events/${ko.slug}/matches/${ko.semis[0]!.matchNo}`);
    expect(detail.games).toEqual([]);
    expect(detail.tie.format).toBe('FIVE_SINGLES');
    expect(detail.tie.lineups).toBeNull();
    expect(detail.tie.rubbers.map((r: { number: number; state: string }) => [r.number, r.state])).toEqual([1, 2, 3, 4, 5].map((n) => [n, 'SCHEDULED']));
    expect(detail.tie.rubbers[0]).toMatchObject({ kind: 'SINGLES', side1Slots: ['A'], side2Slots: ['X'], side1Players: [], side2Players: [], games: [], winnerSide: null });
    expect(JSON.stringify(detail)).not.toContain(hidden.displayName);
  });

  it('an OFFICIAL 3-0 tie: rubbers 4-5 NOT_PLAYED, players by letter, a private profile shown like a side', async () => {
    const tie = ko.semis[0]!;
    for (const number of [1, 2, 3]) await seedRubber(kit.prisma, tie.id, number, won(1));
    await kit.prisma.match.update({ where: { id: tie.id }, data: { status: 'OFFICIAL', resultType: 'NORMAL', winnerSide: 1, games1: 3, games2: 0 } });
    const detail = await data(`events/${ko.slug}/matches/${tie.matchNo}`);
    expect([detail.games1, detail.games2]).toEqual([3, 0]);
    expect(detail.tie.rubbers.map((r: { state: string }) => r.state)).toEqual(['OFFICIAL', 'OFFICIAL', 'OFFICIAL', 'NOT_PLAYED', 'NOT_PLAYED']);
    const [one, two] = [teamOf(tie.side1EntryId), teamOf(tie.side2EntryId)];
    const names = await kit.prisma.player.findMany({ where: { id: { in: [...one.playerIds, ...two.playerIds] } } });
    const nameOf = (id: string) => names.find((p) => p.id === id)!.fullName;
    const [r1, r2] = detail.tie.rubbers;
    expect(r1.side1Players.map((p: { name: string }) => p.name)).toEqual([nameOf(one.playerIds[0]!)]);
    expect(r1.side2Players.map((p: { name: string }) => p.name)).toEqual([nameOf(two.playerIds[0]!)]);
    expect(r1).toMatchObject({ resultType: 'NORMAL', winnerSide: 1, games1: 3, games2: 0, games: [{ number: 1, score1: 11, score2: 5 }, { number: 2, score1: 11, score2: 5 }, { number: 3, score1: 11, score2: 5 }] });
    expect(r2.side1Players).toEqual([{ name: hidden.displayName, nameEn: null, club: null, slug: null }]);
    expect(r1.side1Players[0].slug).toEqual(expect.any(String));
    expect(detail.tie.lineups.side1.map((l: { slot: string }) => l.slot)).toEqual(['A', 'B', 'C']);
    expect(detail.tie.lineups.side2.map((l: { slot: string }) => l.slot)).toEqual(['X', 'Y', 'Z']);
    expect(JSON.stringify(detail)).not.toContain(hidden.legalName);
    expect(detail.tie.rubbers[3]).toMatchObject({ side1Players: [{ name: nameOf(one.playerIds[0]!) }], games1: null, games: [] });
  });

  it('a LIVE tie at 1-1 in rubbers shows 1/1 on its cards', async () => {
    const tie = ko.semis[1]!;
    await lineups(tie);
    await seedRubber(kit.prisma, tie.id, 1, won(1));
    await seedRubber(kit.prisma, tie.id, 2, won(2));
    const { pointsPerGame } = (await kit.prisma.subEvent.findUniqueOrThrow({ where: { id: worlds[0]!.subEventId }, include: { matchFormat: true } })).matchFormat;
    await seedRubber(kit.prisma, tie.id, 3, { status: 'LIVE', games: [{ score1: pointsPerGame, score2: 0 }, { score1: 5, score2: 3 }] });
    await kit.prisma.match.update({ where: { id: tie.id }, data: { status: 'LIVE', startedAt: new Date() } });
    const live = (await data(`events/${ko.slug}/matches?state=live`)).items;
    expect(live.map((c: { matchNo: number; games1: number; games2: number; games: unknown[] }) => [c.matchNo, c.games1, c.games2, c.games])).toEqual([[tie.matchNo, 1, 1, []]]);
    const bracket = await data(`events/${ko.slug}/draws/${ko.code}`);
    const card = bracket.sections[0].rounds[0].matches.find((m: { matchNo: number }) => m.matchNo === tie.matchNo);
    expect([card.games1, card.games2]).toEqual([1, 1]);
    const detail = await data(`events/${ko.slug}/matches/${tie.matchNo}`);
    expect(detail.tie.rubbers.map((r: { state: string }) => r.state)).toEqual(['OFFICIAL', 'OFFICIAL', 'LIVE', 'SCHEDULED', 'SCHEDULED']);
    expect(detail.tie.rubbers[2]).toMatchObject({ games1: 1, games2: 0 });
    expect(detail.tie.lineups.side1).toHaveLength(3);
  });

  it('team page: members with the captain flag, the team ties, and null for other events or unknown teams', async () => {
    const team = teamOf(ko.semis[0]!.side1EntryId);
    const page = await data(`events/${ko.slug}/teams/${team.slug}`);
    expect(page.team).toEqual({ slug: team.slug, name: team.name, nameEn: null, club: null });
    expect(page.subEvent.code).toBe(ko.code);
    expect(sortedPaths(page.members)).toEqual(['[].club', '[].isCaptain', '[].name', '[].nameEn', '[].slug']);
    expect(page.members).toHaveLength(3);
    expect(page.members.filter((m: { isCaptain: boolean }) => m.isCaptain)).toHaveLength(1);
    expect(page.members.find((m: { name: string }) => m.name === hidden.displayName)).toMatchObject({ slug: null });
    expect(JSON.stringify(page)).not.toContain(hidden.legalName);
    expect(page.ties.map((t: { matchNo: number }) => t.matchNo)).toEqual([ko.semis[0]!.matchNo]);
    expect(page.ties[0].side1.team.slug).toBe(team.slug);
    expect((await get(`events/${ko.slug}/teams/team-nope`).expect(200)).body).toEqual({ data: null });
    const other = await world({}, 1);
    expect((await get(`events/${ko.slug}/teams/${other.teams[0]!.slug}`).expect(200)).body).toEqual({ data: null });
    expect((await data(`events/${other.slug}/teams/${other.teams[0]!.slug}`)).ties).toEqual([]);
  });

  it('entries list one team side per team; event detail counts members and names the team champion', async () => {
    const entries = await data(`events/${ko.slug}/entries/${ko.code}`);
    expect(entries.total).toBe(4);
    expect(entries.items.map((s: { team: { slug: string } }) => s.team.slug).sort()).toEqual(ko.teams.map((t) => t.slug).sort());
    expect(entries.items.every((s: { players: unknown[] }) => s.players.length === 0)).toBe(true);
    const champion = teamOf(ko.semis[0]!.side1EntryId);
    await kit.prisma.match.update({ where: { id: ko.final.id }, data: { side1EntryId: champion.entryId, side2EntryId: teamOf(ko.semis[1]!.side1EntryId).entryId, ...won(1), games: undefined } });
    const event = await data(`events/${ko.slug}`);
    expect(event.champions).toEqual([{ subEventCode: ko.code, side: { seed: null, quota: null, players: [], team: { slug: champion.slug, name: champion.name, nameEn: null, club: null } } }]);
    expect(event.stats.players).toBe(12);
    expect(event.subEvents[0].entryCount).toBe(4);
  });

  it('group standings carry rubbers won and lost', async () => {
    const made = await world({ format: 'GROUP_KNOCKOUT' }, 3);
    ruleId = (await createScoringRule(kit, made.w.tag, 'KEEP_PLAYED_RESULTS')).id;
    await kit.prisma.subEvent.update({ where: { id: made.w.subEventId }, data: { groupScoringRuleId: ruleId } });
    const drawId = await publishDraw(made.w.subEventId, 'GROUP');
    const group = await kit.prisma.group.findFirstOrThrow({ where: { drawId } });
    const entryId = made.teams[0]!.entryId;
    await kit.prisma.groupStanding.upsert({
      where: { groupId_entryId: { groupId: group.id, entryId } },
      create: { groupId: group.id, entryId, rubbersFor: 5, rubbersAgainst: 1 },
      update: { rubbersFor: 5, rubbersAgainst: 1 },
    });
    const groups = await data(`events/${made.slug}/groups/${made.code}`);
    const row = groups.groups[0].standings.find((s: { side: { team: { slug: string } } }) => s.side.team.slug === made.teams[0]!.slug);
    expect(row).toMatchObject({ rubbersFor: 5, rubbersAgainst: 1, side: { players: [] } });
  });
});
