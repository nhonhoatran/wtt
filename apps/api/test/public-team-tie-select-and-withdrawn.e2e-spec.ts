import type { Match } from '@kamito/db';
import { PUBLIC_ACCOUNT_ROUTES } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openEventForRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit } from './support/public-account-kit.js';
import { publicGet } from './support/public-api-kit.js';
import { cleanupTeamWorlds, createTeamPlayers, seedRubber, teamSubEvent, type TeamWorld } from './support/team-fixtures.js';
import { publicTeamWorld, publishTeamDraw, seedBothLineups, won, type TeamRow } from './support/public-team-world.js';

describe('public team ties: privacy of unstarted ties, narrowed rubber select, withdrawn team, team submit (real Postgres)', () => {
  let kit: PublicAccountKit;
  let secret: string;
  let cookie: string;
  const worlds: TeamWorld[] = [];
  let ko: { slug: string; code: string; teams: TeamRow[]; semis: Match[] };

  const get = (path: string) => publicGet(kit.admin, secret, path);
  const data = async (path: string) => (await get(path).expect(200)).body.data;
  const teamOf = (entryId: string | null) => ko.teams.find((t) => t.entryId === entryId)!;

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    secret = process.env.SSR_INTERNAL_SECRET!;
    cookie = await kit.adminCookie();
    const made = await publicTeamWorld(kit.admin, worlds, {}, 4);
    const drawId = await publishTeamDraw(kit.admin, cookie, made.w.subEventId, 'MAIN');
    const matches = await kit.prisma.match.findMany({ where: { drawId }, orderBy: { matchNo: 'asc' } });
    ko = { slug: made.slug, code: made.code, teams: made.teams, semis: matches.filter((m) => m.side1EntryId && m.side2EntryId) };
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    try { await cleanupTeamWorlds(kit.admin, worlds); } finally { await kit.close(); }
  }, 120_000);

  it('an unstarted tie with saved line-ups publishes no line-up and names no rubber player', async () => {
    const tie = ko.semis[0]!;
    await seedBothLineups(kit.admin, tie, teamOf(tie.side1EntryId), teamOf(tie.side2EntryId));
    const detail = await data(`events/${ko.slug}/matches/${tie.matchNo}`);
    expect(detail.tie.lineups).toBeNull();
    for (const r of detail.tie.rubbers) expect([r.side1Players, r.side2Players]).toEqual([[], []]);
    const names = await kit.prisma.player.findMany({ where: { id: { in: [...teamOf(tie.side1EntryId).playerIds, ...teamOf(tie.side2EntryId).playerIds] } } });
    for (const p of names) expect(JSON.stringify(detail)).not.toContain(p.fullName);
  });

  it('a LIVE tie at 1-1 keeps card totals 1/1 and an OFFICIAL tie keeps its stored totals', async () => {
    const live = ko.semis[0]!;
    await seedRubber(kit.prisma, live.id, 1, won(1));
    await seedRubber(kit.prisma, live.id, 2, won(2));
    await kit.prisma.match.update({ where: { id: live.id }, data: { status: 'LIVE', startedAt: new Date() } });
    const done = ko.semis[1]!;
    for (const n of [1, 2, 3]) await seedRubber(kit.prisma, done.id, n, won(2));
    await kit.prisma.match.update({ where: { id: done.id }, data: { status: 'OFFICIAL', resultType: 'NORMAL', winnerSide: 2, games1: 0, games2: 3 } });
    const bracket = await data(`events/${ko.slug}/draws/${ko.code}`);
    const cards = bracket.sections[0].rounds[0].matches as { matchNo: number; games1: number; games2: number }[];
    const totals = (no: number) => { const c = cards.find((m) => m.matchNo === no)!; return [c.games1, c.games2]; };
    expect(totals(live.matchNo)).toEqual([1, 1]);
    expect(totals(done.matchNo)).toEqual([0, 3]);
    const detail = await data(`events/${ko.slug}/matches/${live.matchNo}`);
    expect([detail.games1, detail.games2]).toEqual([1, 1]);
  });

  it('a withdrawn team answers data null on its team page while another team still answers', async () => {
    const [kept, gone] = [ko.teams[0]!, ko.teams[3]!];
    expect((await data(`events/${ko.slug}/teams/${gone.slug}`)).team.slug).toBe(gone.slug);
    await kit.prisma.entry.update({ where: { id: gone.entryId }, data: { status: 'WITHDRAWN' } });
    expect((await get(`events/${ko.slug}/teams/${gone.slug}`).expect(200)).body).toEqual({ data: null });
    expect((await data(`events/${ko.slug}/teams/${kept.slug}`)).team.slug).toBe(kept.slug);
  });

  it('a TEAM sub-event submit answers 422 TEAM_REGISTRATION_UNSUPPORTED with the fixed message', async () => {
    // A separate world without a published draw: a locked draw would answer REGISTRATION_CLOSED first.
    const open = await teamSubEvent(kit.admin, 'FIVE_SINGLES');
    worlds.push(open);
    await openEventForRegistration(kit.prisma, open.eventId);
    const [playerId] = await createTeamPlayers(kit.admin, open, 1);
    const visitor = await kit.visitor('p38a');
    const res = await kit.post(PUBLIC_ACCOUNT_ROUTES.registrations, { subEventId: open.subEventId, playerIds: [playerId], locale: 'vi' }, visitor.cookie).expect(422);
    expect(res.body.error).toMatchObject({ code: 'TEAM_REGISTRATION_UNSUPPORTED', message: 'Team sub-events take no online registration' });
  });
});
