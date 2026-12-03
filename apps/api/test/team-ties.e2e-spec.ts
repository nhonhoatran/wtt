import type { Match } from '@kamito/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit, type TestUser } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { stepUp, straightWin } from './support/match-flow-helpers.js';
import { publishTeamDraw } from './support/public-team-world.js';
import { cleanupTeamWorlds, type TeamWorld } from './support/team-fixtures.js';
import { sidesOf, TieApi, teamDrawWorld, type TeamSide } from './support/team-tie-api.js';

const REASON = 'Nhập nhầm trận con';

describe('team ties: line-ups, rubbers and the tie decision (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: TestUser;
  let cookie: string;
  let api: TieApi;
  const worlds: TeamWorld[] = [];
  let teams: TeamSide[];
  let semis: Match[];
  let final: Match;

  const code = (res: { status: number; body: { error?: { code: string } } }) => [res.status, res.body.error?.code];
  const tie = (i: number) => semis[i]!;
  const post = async (id: string, action: string, body: object = {}) => kit.write('post', `${API}/matches/${id}/${action}`, cookie, { expectedVersion: await api.version(id), ...body });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.createUser({ role: 'ADMIN' });
    cookie = await kit.signIn(admin);
    api = new TieApi(kit, cookie);
    const made = await teamDrawWorld(kit, worlds, 'FIVE_SINGLES', 4, 3);
    teams = made.teams;
    const drawId = await publishTeamDraw(kit, cookie, made.w.subEventId, 'MAIN');
    const matches = await kit.prisma.match.findMany({ where: { drawId }, orderBy: { matchNo: 'asc' } });
    semis = matches.filter((m) => m.side1EntryId && m.side2EntryId);
    final = matches.find((m) => !m.side1EntryId && !m.side2EntryId)!;
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    await cleanupTeamWorlds(kit, worlds);
    await kit.close();
  }, 120_000);

  it('refuses a line-up naming a non-member or one player in two singles slots, and a rubber before line-ups', async () => {
    const [one, two] = sidesOf(tie(0), teams);
    const stranger = await api.lineup(tie(0).id, 1, { A: two.playerIds[0]!, B: one.playerIds[1]!, C: one.playerIds[2]! });
    expect(code(stranger)).toEqual([422, 'LINEUP_INVALID']);
    const twice = await api.lineup(tie(0).id, 1, { A: one.playerIds[0]!, B: one.playerIds[0]!, C: one.playerIds[2]! });
    expect(code(twice)).toEqual([422, 'LINEUP_INVALID']);
    const unknownSlot = await api.lineup(tie(0).id, 1, { X: one.playerIds[0]! });
    expect(code(unknownSlot)).toEqual([422, 'LINEUP_INVALID']);
    expect(code(await api.rubber(tie(0).id, 1, { confirm: false }))).toEqual([409, 'LINEUP_MISSING']);
  });

  it('saves line-ups (creating the rubbers), refuses rubbers out of order and starts the tie with progress', async () => {
    await api.lineups(tie(0), teams);
    expect(await kit.prisma.teamRubber.count({ where: { matchId: tie(0).id } })).toBe(5);
    const { format } = await api.detail(tie(0).id);
    expect(code(await api.rubber(tie(0).id, 2, { games: straightWin(format, 1), confirm: true }))).toEqual([409, 'RUBBER_OUT_OF_ORDER']);
    // A later rubber cannot start early either (it would stay LIVE inside a decided tie).
    expect(code(await api.rubber(tie(0).id, 4, { confirm: false }))).toEqual([409, 'RUBBER_OUT_OF_ORDER']);

    const live = await api.rubber(tie(0).id, 1, { games: [{ score1: 11, score2: 4 }], confirm: false });
    expect(live.status).toBe(200);
    expect(live.body.data).toMatchObject({ status: 'LIVE', isTie: true });
    expect(live.body.data.tie.rubbers[0]).toMatchObject({ state: 'LIVE', games: [{ score1: 11, score2: 4 }] });
    expect(live.body.data.tie.lockedSlots).toEqual({ side1: ['A'], side2: ['X'] });
  });

  it('locks a slot once its rubber started, but not the others', async () => {
    const [one] = sidesOf(tie(0), teams);
    const [p0, p1, p2] = one.playerIds as [string, string, string];
    expect(code(await api.lineup(tie(0).id, 1, { A: p1, B: p0, C: p2 }))).toEqual([409, 'LINEUP_SLOT_LOCKED']);
    expect((await api.lineup(tie(0).id, 1, { A: p0, B: p2, C: p1 })).status).toBe(200);
    expect((await api.lineup(tie(0).id, 1, { A: p0, B: p1, C: p2 })).status).toBe(200);
  });

  it('refuses the match-level writes on a tie and a stale version', async () => {
    for (const action of ['start', 'save-progress', 'un-start']) expect(code(await post(tie(0).id, action, { games: [] }))).toEqual([409, 'TIE_USE_RUBBERS']);
    expect(code(await post(tie(0).id, 'amend-scores', { games: [], reason: REASON }))).toEqual([409, 'TIE_USE_RUBBERS']);
    expect(code(await post(tie(0).id, 'confirm', { resultType: 'NORMAL', games: [] }))).toEqual([409, 'TIE_USE_RUBBERS']);
    expect(code(await post(tie(0).id, 'confirm', { resultType: 'WALKOVER', winnerSide: 1, games: [] }))).toEqual([409, 'TIE_USE_RUBBERS']);
    const stale = await kit.write('put', `${API}/matches/${tie(0).id}/rubbers/1`, cookie, { games: [], confirm: false, expectedVersion: (await api.version(tie(0).id)) - 1 });
    expect(code(stale)).toEqual([409, 'MATCH_VERSION_CONFLICT']);
  });

  it('three rubbers for side 1 decide the tie 3-0, advance the winner and close the rest', async () => {
    await api.play(tie(0).id, [1, 1, 1]);
    const detail = await api.detail(tie(0).id);
    expect(detail).toMatchObject({ status: 'OFFICIAL', resultType: 'NORMAL', winnerSide: 1, games1: 3, games2: 0 });
    expect(detail.tie).toMatchObject({ score1: 3, score2: 0, nextRubber: null });
    expect(detail.tie.rubbers.map((r: { state: string }) => r.state)).toEqual(['OFFICIAL', 'OFFICIAL', 'OFFICIAL', 'NOT_PLAYED', 'NOT_PLAYED']);
    const next = await kit.prisma.match.findUniqueOrThrow({ where: { id: final.id } });
    expect([next.side1EntryId, next.side2EntryId]).toContain(tie(0).side1EntryId);
    expect(code(await api.rubber(tie(0).id, 4, { confirm: false }))).toEqual([409, 'TIE_DECIDED']);
    const audits = await kit.prisma.auditLog.findMany({ where: { entityId: tie(0).id }, select: { action: true } });
    expect(new Set(audits.map((a) => a.action))).toEqual(new Set(['match.lineup.save', 'match.rubber.save', 'match.rubber.confirm', 'match.confirm']));
  });

  it('a whole-team walkover decides a tie before any rubber and advances the winner; it takes no games', async () => {
    const withGames = await post(tie(1).id, 'confirm', { resultType: 'DISQUALIFIED', winnerSide: 1, games: [{ score1: 11, score2: 3 }, { score1: 5, score2: 2 }] });
    expect(code(withGames)).toEqual([422, 'VALIDATION_FAILED']);
    expect(await kit.prisma.game.count({ where: { matchId: tie(1).id } })).toBe(0);
    const res = await post(tie(1).id, 'confirm', { resultType: 'WALKOVER', winnerSide: 2, games: [] });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'OFFICIAL', resultType: 'WALKOVER', winnerSide: 2 });
    expect(res.body.data.tie.rubbers.map((r: { state: string }) => r.state)).toEqual(Array(5).fill('NOT_PLAYED'));
    const next = await kit.prisma.match.findUniqueOrThrow({ where: { id: final.id } });
    expect([next.side1EntryId, next.side2EntryId]).toContain(tie(1).side2EntryId);
  });

  it('a reopened tie is LIVE with its rubbers kept; re-confirming a rubber (matches.amend) decides it again', async () => {
    await stepUp(kit, cookie, admin.password);
    const reopened = await post(tie(0).id, 'reopen', { reason: REASON });
    expect(reopened.status).toBe(200);
    expect(reopened.body.data).toMatchObject({ status: 'LIVE', winnerSide: null });
    expect(reopened.body.data.tie.score1).toBe(3);
    const cleared = await kit.prisma.match.findUniqueOrThrow({ where: { id: final.id } });
    expect([cleared.side1EntryId, cleared.side2EntryId]).not.toContain(tie(0).side1EntryId);

    expect(code(await api.rubber(tie(0).id, 4, { confirm: false }))).toEqual([409, 'TIE_DECIDED']);
    expect((await api.winRubber(tie(0).id, 3, 2)).status).toBe(200);
    expect(await api.detail(tie(0).id)).toMatchObject({ status: 'LIVE', games1: 2, games2: 1 });
    // Rubber 4 starts, then rubber 3 is flipped back: the tie is decided again and rubber 4 was not played.
    expect((await api.rubber(tie(0).id, 4, { games: [{ score1: 4, score2: 2 }], confirm: false })).status).toBe(200);
    await api.play(tie(0).id, [1], 3);
    const decided = await api.detail(tie(0).id);
    expect(decided).toMatchObject({ status: 'OFFICIAL', winnerSide: 1, games1: 3, games2: 0 });
    expect(decided.tie.rubbers.map((r: { state: string }) => r.state)).toEqual(['OFFICIAL', 'OFFICIAL', 'OFFICIAL', 'NOT_PLAYED', 'NOT_PLAYED']);
    expect(await kit.prisma.teamRubber.findFirstOrThrow({ where: { matchId: tie(0).id, number: 4 } })).toMatchObject({ status: 'SCHEDULED', startedAt: null, games: [] });
    const confirms = await kit.prisma.auditLog.findMany({ where: { entityId: tie(0).id, action: 'match.confirm' }, orderBy: { createdAt: 'desc' }, take: 1 });
    expect(confirms[0]!.after).toMatchObject({ resetRubbers: [{ number: 4, status: 'LIVE' }] });
    const refilled = await kit.prisma.match.findUniqueOrThrow({ where: { id: final.id } });
    expect([refilled.side1EntryId, refilled.side2EntryId]).toContain(tie(0).side1EntryId);
  });

  it('a reopen clears the later tie\'s rows: the leaving side\'s unstarted line-up, or every row of a reset tie', async () => {
    const finalTie = () => kit.prisma.match.findUniqueOrThrow({ where: { id: final.id } });
    const rows = async () => [await kit.prisma.teamTieLineup.count({ where: { matchId: final.id } }), await kit.prisma.teamRubber.count({ where: { matchId: final.id } })];
    await api.lineups(await finalTie(), teams);
    expect(await rows()).toEqual([6, 5]);
    expect((await post(tie(0).id, 'reopen', { reason: REASON })).status).toBe(200);
    const kept = await kit.prisma.teamTieLineup.findMany({ where: { matchId: final.id }, select: { side: true } });
    expect(kept.length).toBe(3);
    expect((await finalTie())[`side${kept[0]!.side}EntryId` as 'side1EntryId']).toBe(tie(1).side2EntryId);

    await api.play(tie(0).id, [1], 3);
    await api.lineups(await finalTie(), teams);
    expect((await api.rubber(final.id, 1, { games: [{ score1: 5, score2: 2 }], confirm: false })).status).toBe(200);
    const preview = (await kit.get(`${API}/matches/${tie(0).id}/reopen-preview`, cookie).expect(200)).body.data;
    const expectedBlockingIds = [...new Set(preview.blocking.map((c: { matchId: string }) => c.matchId))];
    expect(expectedBlockingIds).toEqual([final.id]);
    expect((await post(tie(0).id, 'reopen', { reason: REASON, force: true, expectedBlockingIds })).status).toBe(200);
    expect(await rows()).toEqual([0, 0]);
    // The reset final keeps what it lost in its audit row (a tie has no Game rows).
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: final.id, action: 'match.resetByReopen' } });
    const before = audit.before as { rubbers: { number: number; status: string; games: unknown }[]; lineups: unknown[] };
    expect([before.rubbers.length, before.lineups.length]).toEqual([5, 6]);
    expect(before.rubbers[0]).toMatchObject({ number: 1, status: 'LIVE', games: [{ score1: 5, score2: 2 }] });
  });
});
