import type { Match } from '@kamito/db';
import type { TeamTieFormatCode } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { straightWin } from './support/match-flow-helpers.js';
import { createUmpire, setTableUmpire } from './support/officials-fixtures.js';
import { publishTeamDraw } from './support/public-team-world.js';
import { cleanupTeamWorlds, type TeamWorld } from './support/team-fixtures.js';
import { scheduleOnTable, sidesOf, TieApi, teamDrawWorld, type TeamSide } from './support/team-tie-api.js';

describe('team ties: umpire scope and the tie presets (real Postgres)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let api: TieApi;
  const worlds: TeamWorld[] = [];
  const venueIds: string[] = [];

  const code = (res: { status: number; body: { error?: { code: string } } }) => [res.status, res.body.error?.code];
  const ids = (players: { id: string }[]) => players.map((p) => p.id);

  /** A published knockout of two teams of `size` players: the tie and its two sides. */
  const oneTie = async (format: TeamTieFormatCode, size: number) => {
    const made = await teamDrawWorld(kit, worlds, format, 2, size);
    const drawId = await publishTeamDraw(kit, cookie, made.w.subEventId, 'MAIN');
    const tie: Match = await kit.prisma.match.findFirstOrThrow({ where: { drawId } });
    return { w: made.w, tie, teams: made.teams, sides: sidesOf(tie, made.teams) as [TeamSide, TeamSide] };
  };

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    api = new TieApi(kit, cookie);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    await cleanupTeamWorlds(kit, worlds);
    await kit.prisma.venue.deleteMany({ where: { id: { in: venueIds } } });
    await kit.close();
  }, 120_000);

  it('the umpire of the tie\'s table enters line-ups and rubbers; others are refused, and so are walkovers and re-confirms', async () => {
    const { w, tie, sides } = await oneTie('FIVE_SINGLES', 3);
    const table = await scheduleOnTable(kit, w, [tie.id]);
    venueIds.push(table.venueId);
    const umpire = await createUmpire(kit, `Umpire ${w.tag}`);
    await setTableUmpire(kit, table.sessionId, table.tableId, umpire.id);
    const own = await kit.signIn(umpire);
    const other = await kit.signIn(await createUmpire(kit, `Other ${w.tag}`));
    const [one, two] = sides;

    expect(code(await api.lineup(tie.id, 1, { A: one.playerIds[0]! }, other))).toEqual([403, 'MATCH_NOT_ASSIGNED']);
    expect((await api.lineup(tie.id, 1, { A: one.playerIds[0]!, B: one.playerIds[1]!, C: one.playerIds[2]! }, own)).status).toBe(200);
    expect((await api.lineup(tie.id, 2, { X: two.playerIds[0]!, Y: two.playerIds[1]!, Z: two.playerIds[2]! }, own)).status).toBe(200);
    expect(code(await api.rubber(tie.id, 1, { confirm: false }, other))).toEqual([403, 'MATCH_NOT_ASSIGNED']);
    expect(code(await api.rubber(tie.id, 1, { resultType: 'WALKOVER', winnerSide: 1, confirm: true }, own))).toEqual([403, 'RESULT_TYPE_NOT_ALLOWED']);
    expect((await api.rubber(tie.id, 1, { games: [{ score1: 3, score2: 1 }], confirm: false }, own)).status).toBe(200);
    expect((await api.winRubber(tie.id, 1, 2, own)).status).toBe(200);
    expect(code(await api.winRubber(tie.id, 1, 1, own))).toEqual([403, 'FORBIDDEN']);
    expect(await api.detail(tie.id)).toMatchObject({ status: 'LIVE', games1: 0, games2: 1 });
  });

  it('DOUBLES_FIRST_FOUR_SINGLES: rubber 1 is B+C against Y+Z', async () => {
    const { tie, teams, sides } = await oneTie('DOUBLES_FIRST_FOUR_SINGLES', 3);
    await api.lineups(tie, teams);
    const [first] = (await api.detail(tie.id)).tie.rubbers;
    expect(first.kind).toBe('DOUBLES');
    expect(ids(first.side1Players)).toEqual([sides[0].playerIds[1], sides[0].playerIds[2]]);
    expect(ids(first.side2Players)).toEqual([sides[1].playerIds[1], sides[1].playerIds[2]]);
  });

  it('FOUR_SINGLES_ONE_DOUBLES: the doubles pair is named after rubber 2, then rubber 3 is played', async () => {
    const { tie, teams, sides } = await oneTie('FOUR_SINGLES_ONE_DOUBLES', 4);
    await api.lineups(tie, teams, ['A', 'B'], ['X', 'Y']);
    await api.play(tie.id, [1, 2]);
    const { format } = await api.detail(tie.id);
    expect(code(await api.rubber(tie.id, 3, { games: straightWin(format, 1), confirm: true }))).toEqual([409, 'LINEUP_MISSING']);

    const [one, two] = sides;
    const [a, b, c, d] = one.playerIds as [string, string, string, string];
    expect(code(await api.lineup(tie.id, 1, { A: a, B: b, D1: c, D2: c }))).toEqual([422, 'LINEUP_INVALID']);
    expect((await api.lineup(tie.id, 1, { A: a, B: b, D1: c, D2: d })).status).toBe(200);
    expect((await api.lineup(tie.id, 2, { X: two.playerIds[0]!, Y: two.playerIds[1]!, D1: two.playerIds[0]!, D2: two.playerIds[3]! })).status).toBe(200);
    const confirmed = await api.winRubber(tie.id, 3, 1);
    expect(confirmed.status).toBe(200);
    const third = confirmed.body.data.tie.rubbers[2];
    expect([third.state, ids(third.side1Players), ids(third.side2Players)]).toEqual(['OFFICIAL', [c, d], [two.playerIds[0], two.playerIds[3]]]);
    expect(confirmed.body.data).toMatchObject({ status: 'LIVE', games1: 2, games2: 1 });
  });
});
