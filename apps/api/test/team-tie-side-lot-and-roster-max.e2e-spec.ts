import type { Match } from '@kamito/db';
import type { TeamTieFormatCode } from '@kamito/shared';
import { stepUp } from './support/match-flow-helpers.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { createUmpire, setTableUmpire } from './support/officials-fixtures.js';
import { publicGet } from './support/public-api-kit.js';
import { publishTeamDraw } from './support/public-team-world.js';
import { cleanupTeamWorlds, createTeamPlayers, type TeamWorld } from './support/team-fixtures.js';
import { scheduleOnTable, sidesOf, TieApi, teamDrawWorld, type TeamSide } from './support/team-tie-api.js';

/** V2-02e: A-B-C / X-Y-Z side by lot per tie, and the roster maximum per sub-event (real Postgres). */
describe('team side lot and roster maximum', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let secret: string;
  let api: TieApi;
  const worlds: TeamWorld[] = [];
  const venueIds: string[] = [];

  const code = (res: { status: number; body: { error?: { code: string } } }) => [res.status, res.body.error?.code];
  const subEventUrl = (w: TeamWorld) => `${API}/events/${w.eventId}/sub-events/${w.subEventId}`;
  const patch = (w: TeamWorld, body: object) => kit.write('patch', subEventUrl(w), cookie, body);
  const setSides = async (id: string, abcSide: number, cookieOf = cookie) =>
    kit.write('put', `${API}/matches/${id}/tie-sides`, cookieOf, { abcSide, expectedVersion: await api.version(id) });

  /** A published knockout of two teams of `size` players; `sideByLot` is switched on before the draw. */
  async function oneTie(format: TeamTieFormatCode, size: number, sideByLot: boolean) {
    const made = await teamDrawWorld(kit, worlds, format, 2, size);
    if (sideByLot) await patch(made.w, { teamSideByLot: true }).expect(200);
    const drawId = await publishTeamDraw(kit, cookie, made.w.subEventId, 'MAIN');
    const tie: Match = await kit.prisma.match.findFirstOrThrow({ where: { drawId } });
    return { w: made.w, tie, sides: sidesOf(tie, made.teams) as [TeamSide, TeamSide], teams: made.teams };
  }

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    secret = process.env.SSR_INTERNAL_SECRET!;
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    api = new TieApi(kit, cookie);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    await cleanupTeamWorlds(kit, worlds);
    await kit.prisma.venue.deleteMany({ where: { id: { in: venueIds } } });
    await kit.close();
  }, 120_000);

  it('switch off: the lot route is refused and every letter stays on side 1 = A-B-C', async () => {
    const { w, tie, teams } = await oneTie('FIVE_SINGLES', 3, false);
    expect(code(await setSides(tie.id, 2))).toEqual([409, 'TIE_SIDES_NOT_ENABLED']);
    await api.lineups(tie, teams);
    const detail = await api.detail(tie.id);
    expect(detail.tie).toMatchObject({ abcSide: 1, sideByLot: false, sidesLocked: true, sidesPending: false });
    expect(detail.tie.rubbers[0]).toMatchObject({ side1Slots: ['A'], side2Slots: ['X'] });
    const event = await kit.prisma.event.findUniqueOrThrow({ where: { id: w.eventId } });
    const pub = (await publicGet(kit, secret, `events/${event.slug}/matches/${tie.matchNo}`).expect(200)).body.data;
    expect(pub.tie.rubbers[3]).toMatchObject({ side1Slots: ['A'], side2Slots: ['Y'] });
    expect(pub.tie.lineups).toBeNull();
  });

  it('switch on: line-ups wait for the lot; lot 2 gives side 2 A-B-C and side 1 X-Y-Z', async () => {
    const { w, tie, sides } = await oneTie('FIVE_SINGLES', 3, true);
    const [one, two] = sides;
    const before = await api.detail(tie.id);
    expect(before.tie).toMatchObject({ sideByLot: true, sidesPending: true, abcSide: 1 });
    expect(code(await api.lineup(tie.id, 1, { A: one.playerIds[0]! }))).toEqual([409, 'TIE_SIDES_REQUIRED']);
    expect(code(await setSides(tie.id, 3))).toEqual([422, 'VALIDATION_FAILED']);

    const set = await setSides(tie.id, 2);
    expect(set.status).toBe(200);
    expect(set.body.data.tie).toMatchObject({ abcSide: 2, sidesPending: false, sidesLocked: false });
    expect(set.body.data.tie.rubbers[0]).toMatchObject({ side1Slots: ['X'], side2Slots: ['A'] });
    const audit = await kit.prisma.auditLog.findMany({ where: { entityId: tie.id, action: 'match.tieSides.set' } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ before: { abcSide: null }, after: { abcSide: 2 } });

    // Letters of the other side are refused.
    expect(code(await api.lineup(tie.id, 1, { A: one.playerIds[0]! }))).toEqual([422, 'LINEUP_INVALID']);
    expect(code(await api.lineup(tie.id, 2, { X: two.playerIds[0]! }))).toEqual([422, 'LINEUP_INVALID']);
    const [s1, s2] = [one.playerIds, two.playerIds];
    expect((await api.lineup(tie.id, 1, { X: s1[0]!, Y: s1[1]!, Z: s1[2]! })).status).toBe(200);
    expect((await api.lineup(tie.id, 2, { A: s2[0]!, B: s2[1]!, C: s2[2]! })).status).toBe(200);

    // Rubber 1 is side 2's A against side 1's X; winnerSide stays relative to the match sides.
    const view = (await api.detail(tie.id)).tie;
    expect(view.sidesLocked).toBe(true);
    expect(view.rubbers[0].side1Players.map((p: { id: string }) => p.id)).toEqual([s1[0]]);
    expect(view.rubbers[0].side2Players.map((p: { id: string }) => p.id)).toEqual([s2[0]]);
    expect(view.rubbers[3]).toMatchObject({ side1Slots: ['Y'], side2Slots: ['A'] });
    expect(code(await setSides(tie.id, 1))).toEqual([409, 'TIE_SIDES_LOCKED']);

    await api.play(tie.id, [2, 2]);
    const live = await api.detail(tie.id);
    expect(live).toMatchObject({ games1: 0, games2: 2 });
    expect(live.tie.rubbers[0]).toMatchObject({ winnerSide: 2, games1: 0, games2: 3 });
    // Slot A (side 2) played rubber 1: its player is locked, also through the API.
    expect(code(await api.lineup(tie.id, 2, { A: s2[1]!, B: s2[0]!, C: s2[2]! }))).toEqual([409, 'LINEUP_SLOT_LOCKED']);
    expect(live.tie.lockedSlots.side2).toContain('A');
    expect(live.tie.lockedSlots.side1).toContain('X');

    const event = await kit.prisma.event.findUniqueOrThrow({ where: { id: w.eventId } });
    const pub = (await publicGet(kit, secret, `events/${event.slug}/matches/${tie.matchNo}`).expect(200)).body.data;
    expect(pub.tie.rubbers[0]).toMatchObject({ side1Slots: ['X'], side2Slots: ['A'] });
    expect(pub.tie.lineups.side2.map((l: { slot: string }) => l.slot)).toEqual(['A', 'B', 'C']);
    expect(pub.tie.lineups.side1.map((l: { slot: string }) => l.slot)).toEqual(['X', 'Y', 'Z']);

    await api.play(tie.id, [2], 3);
    const done = await api.detail(tie.id);
    expect(done).toMatchObject({ status: 'OFFICIAL', winnerSide: 2, games1: 0, games2: 3 });
    expect(code(await setSides(tie.id, 1))).toEqual([409, 'TIE_DECIDED']);
  });

  it('a lot can be corrected until a line-up row exists', async () => {
    const { tie } = await oneTie('FIVE_SINGLES', 3, true);
    expect((await setSides(tie.id, 2)).status).toBe(200);
    expect((await setSides(tie.id, 1)).status).toBe(200);
    expect(await kit.prisma.match.findUniqueOrThrow({ where: { id: tie.id } })).toMatchObject({ teamAbcSide: 1 });
  });

  it('the umpire scope applies to the lot, and the print sheet follows it', async () => {
    const { w, tie } = await oneTie('FIVE_SINGLES', 3, true);
    const table = await scheduleOnTable(kit, w, [tie.id]);
    venueIds.push(table.venueId);
    const umpire = await createUmpire(kit, `Umpire ${w.tag}`);
    await setTableUmpire(kit, table.sessionId, table.tableId, umpire.id);
    const own = await kit.signIn(umpire);
    const other = await kit.signIn(await createUmpire(kit, `Other ${w.tag}`));
    const sheetOf = async () => {
      const res = await kit.get(`${API}/events/${w.eventId}/match-sheets`, cookie).expect(200);
      return (res.body.data.sheets as { matchId: string; abcPending: boolean; rubbers: { label: string }[] }[]).find((s) => s.matchId === tie.id)!;
    };

    expect(code(await setSides(tie.id, 2, other))).toEqual([403, 'MATCH_NOT_ASSIGNED']);
    expect(await sheetOf()).toMatchObject({ abcPending: true });
    expect((await sheetOf()).rubbers[0]!.label).toBe('A – X');
    expect((await setSides(tie.id, 2, own)).status).toBe(200);
    const sheet = await sheetOf();
    expect(sheet.abcPending).toBe(false);
    expect(sheet.rubbers.map((r) => r.label)).toEqual(['X – A', 'Y – B', 'Z – C', 'Y – A', 'X – B']);
  });

  it('reopening a feeder tie force-resets the later tie: its lot is cleared and recorded in the audit', async () => {
    const admin = await kit.createUser({ role: 'ADMIN' });
    const own = await kit.signIn(admin);
    await stepUp(kit, own, admin.password);
    const made = await teamDrawWorld(kit, worlds, 'FIVE_SINGLES', 4, 3);
    await patch(made.w, { teamSideByLot: true }).expect(200);
    const drawId = await publishTeamDraw(kit, cookie, made.w.subEventId, 'MAIN');
    const matches = await kit.prisma.match.findMany({ where: { drawId }, orderBy: { matchNo: 'asc' } });
    const semis = matches.filter((m) => m.side1EntryId && m.side2EntryId);
    const final = matches.find((m) => !m.side1EntryId && !m.side2EntryId)!;
    const lineUpAndWin = async (tie: Match, winners: (1 | 2)[]) => {
      expect((await setSides(tie.id, 1)).status).toBe(200);
      await api.lineups(tie, made.teams);
      await api.play(tie.id, winners);
    };
    await lineUpAndWin(semis[0]!, [1, 1, 1]);
    await lineUpAndWin(semis[1]!, [1, 1, 1]);
    const ready = await kit.prisma.match.findUniqueOrThrow({ where: { id: final.id } });
    expect((await setSides(final.id, 2)).status).toBe(200);
    await api.lineups(ready, made.teams, ['X', 'Y', 'Z'], ['A', 'B', 'C']);
    expect((await api.rubber(final.id, 1, { games: [{ score1: 5, score2: 2 }], confirm: false })).status).toBe(200);

    const preview = (await kit.get(`${API}/matches/${semis[0]!.id}/reopen-preview`, cookie).expect(200)).body.data;
    const expectedBlockingIds = [...new Set(preview.blocking.map((c: { matchId: string }) => c.matchId))];
    const reopened = await kit.write('post', `${API}/matches/${semis[0]!.id}/reopen`, own, { expectedVersion: await api.version(semis[0]!.id), reason: 'Nhập nhầm trận con', force: true, expectedBlockingIds });
    expect(reopened.status).toBe(200);
    expect(await kit.prisma.match.findUniqueOrThrow({ where: { id: final.id } })).toMatchObject({ teamAbcSide: null });
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: final.id, action: 'match.resetByReopen' } });
    expect(audit.before).toMatchObject({ abcSide: 2 });
  });

  it('a format change or an unchanged override behaves as before, even with a roster above the new preset maximum', async () => {
    const made = await teamDrawWorld(kit, worlds, 'FIVE_SINGLES', 1, 5);
    await patch(made.w, { teamFormat: 'FOUR_SINGLES_ONE_DOUBLES', teamRosterMax: null }).expect(200);
    await patch(made.w, { name: 'Đổi tên', teamRosterMax: null }).expect(200);
    expect(code(await patch(made.w, { teamRosterMax: 3 }))).toEqual([409, 'TEAM_ROSTER_MAX_TOO_LOW']);
  });

  it('refuses the lot on a singles match', async () => {
    const { tie } = await oneTie('FIVE_SINGLES', 3, true);
    await kit.prisma.subEvent.update({ where: { id: tie.subEventId }, data: { teamFormat: null } });
    expect(code(await setSides(tie.id, 2))).toEqual([422, 'NOT_A_TEAM_ENTRY']);
  });

  it('the lot switch locks with the draw; both fields refuse non-TEAM sub-events and a bad range', async () => {
    const made = await teamDrawWorld(kit, worlds, 'FIVE_SINGLES', 2, 3);
    expect((await patch(made.w, { teamSideByLot: true }).expect(200)).body.data).toMatchObject({ teamSideByLot: true, teamRosterMax: null });
    expect(code(await patch(made.w, { teamRosterMax: 9 }))).toEqual([422, 'TEAM_ROSTER_MAX_INVALID']);
    expect(code(await patch(made.w, { teamRosterMax: 2 }))).toEqual([422, 'TEAM_ROSTER_MAX_INVALID']);
    await kit.write('post', `${API}/sub-events/${made.w.subEventId}/draws`, cookie, { kind: 'MAIN' }).expect(201);
    expect(code(await patch(made.w, { teamSideByLot: false }))).toEqual([409, 'SUB_EVENT_HAS_DRAFT_DRAW']);
    expect((await patch(made.w, { teamSideByLot: true }).expect(200)).body.data.teamSideByLot).toBe(true);
    expect((await patch(made.w, { teamRosterMax: 5 }).expect(200)).body.data.teamRosterMax).toBe(5);

    const ms = await kit.prisma.discipline.findFirstOrThrow({ where: { code: 'MS' } });
    const create = (body: object) => kit.write('post', `${API}/events/${made.w.eventId}/sub-events`, cookie, { disciplineId: ms.id, format: 'KNOCKOUT', ...body });
    expect(code(await create({ teamSideByLot: true }))).toEqual([422, 'TEAM_FORMAT_NOT_ALLOWED']);
    expect(code(await create({ teamRosterMax: 4 }))).toEqual([422, 'TEAM_FORMAT_NOT_ALLOWED']);
  });

  it('roster maximum: 5 accepts a fifth member, null keeps the preset 4, lowering below a roster is refused', async () => {
    const made = await teamDrawWorld(kit, worlds, 'FOUR_SINGLES_ONE_DOUBLES', 1, 4);
    const [team] = made.teams as [TeamSide];
    const add = async () => {
      const [playerId] = await createTeamPlayers(kit, made.w, 1);
      return kit.write('post', `${API}/entries/${team.entryId}/team-members`, cookie, { playerId });
    };
    expect(code(await add())).toEqual([409, 'TEAM_FULL']);
    expect(code(await patch(made.w, { teamRosterMax: 1 }))).toEqual([422, 'TEAM_ROSTER_MAX_INVALID']);
    await patch(made.w, { teamRosterMax: 5 }).expect(200);
    expect((await add()).status).toBe(201);
    const full = await add();
    expect(code(full)).toEqual([409, 'TEAM_FULL']);
    expect(full.body.error.message).toContain('tối đa của nội dung này');

    const low = await patch(made.w, { teamRosterMax: 4 });
    expect(code(low)).toEqual([409, 'TEAM_ROSTER_MAX_TOO_LOW']);
    expect(low.body.error.message).toContain('đã có 5 VĐV');
    expect(code(await patch(made.w, { teamRosterMax: null }))).toEqual([409, 'TEAM_ROSTER_MAX_TOO_LOW']);
    expect((await patch(made.w, { teamRosterMax: 5 }).expect(200)).body.data.teamRosterMax).toBe(5);
  });
});
