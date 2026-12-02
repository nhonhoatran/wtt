import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit, type TestUser } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { stepUp, straightWin, winWithOneGameLost } from './support/match-flow-helpers.js';
import { createUmpire, scheduledMatchOnTable, setTableUmpire, type TableMatches } from './support/officials-fixtures.js';
import { createSchedulingFixture, type SchedulingFixture } from './support/scheduling-fixtures.js';

describe('chief referee rights, amend tracking and the frozen umpire on reopen (real Postgres)', () => {
  let kit: AuthTestKit;
  let sf: SchedulingFixture;
  let tm: TableMatches;
  let admin: TestUser;
  let chief: TestUser;
  let operator: TestUser;
  let umpA: TestUser;
  let umpB: TestUser;
  const cookies: Record<'admin' | 'chief' | 'operator' | 'umpA', string> = { admin: '', chief: '', operator: '', umpA: '' };
  let semi: string;

  const row = (id: string) => kit.prisma.match.findUniqueOrThrow({ where: { id } });
  const format = async (id: string) => (await kit.get(`${API}/matches/${id}`, cookies.admin).expect(200)).body.data.format;
  const post = async (cookie: string, id: string, action: string, body: object) =>
    kit.write('post', `${API}/matches/${id}/${action}`, cookie, { expectedVersion: (await row(id)).version, ...body });
  const confirm = async (cookie: string, id: string, side: 1 | 2 = 1) =>
    post(cookie, id, 'confirm', { resultType: 'NORMAL', games: straightWin(await format(id), side) });
  const amend = async (cookie: string, id: string) =>
    post(cookie, id, 'amend-scores', { reason: 'typo in game scores', games: winWithOneGameLost(await format(id), 1) });
  const reopen = (cookie: string, id: string, body: object = {}) => post(cookie, id, 'reopen', { reason: 'wrong match entered', ...body });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    [admin, operator] = [await kit.createUser({ role: 'ADMIN' }), await kit.createUser({ role: 'RESULTS_OPERATOR' })];
    chief = await createUmpire(kit, 'Chief Ref', 'CHIEF_REFEREE');
    [umpA, umpB] = [await createUmpire(kit, 'Ump A'), await createUmpire(kit, 'Ump B')];
    cookies.admin = await kit.signIn(admin);
    cookies.chief = await kit.signIn(chief);
    cookies.operator = await kit.signIn(operator);
    cookies.umpA = await kit.signIn(umpA);
    sf = await createSchedulingFixture(kit, cookies.admin);
    tm = await scheduledMatchOnTable(kit, sf);
    await setTableUmpire(kit, tm.sessionId, tm.tableA, umpA.id);
    await setTableUmpire(kit, tm.sessionId, tm.tableB, umpB.id);
    semi = (await row(tm.matchA)).nextMatchId!;
    await stepUp(kit, cookies.chief, chief.password);
    await stepUp(kit, cookies.admin, admin.password);
  }, 120_000);

  afterAll(async () => {
    await sf?.cleanup();
    await kit?.close();
  }, 60_000);

  it('records who amended without touching the official, and clears it on reopen', async () => {
    await confirm(cookies.operator, tm.matchA).then((r) => expect(r.status).toBe(200));
    const amended = await amend(cookies.chief, tm.matchA);
    expect(amended.status).toBe(200);
    const afterChief = await row(tm.matchA);
    expect(afterChief).toMatchObject({ officialById: operator.id, amendedById: chief.id });
    expect(afterChief.amendedAt).toBeInstanceOf(Date);

    await amend(cookies.operator, tm.matchA).then((r) => expect(r.status).toBe(200));
    expect((await row(tm.matchA)).amendedById).toBe(operator.id);

    const res = await reopen(cookies.chief, tm.matchA);
    expect(res.status).toBe(200);
    expect(await row(tm.matchA)).toMatchObject({ status: 'LIVE', officialById: null, amendedAt: null, amendedById: null });
  });

  it('reopen always clears the frozen umpire so the match follows its table again', async () => {
    await confirm(cookies.umpA, tm.matchA).then((r) => expect(r.status).toBe(200));
    expect((await row(tm.matchA)).umpireUserId).toBe(umpA.id);
    await reopen(cookies.chief, tm.matchA).then((r) => expect(r.status).toBe(200));
    expect((await row(tm.matchA)).umpireUserId).toBeNull();

    // Table B belongs to umpire B; umpire A was chosen for this match only: the reopen drops that too.
    await kit.prisma.match.update({ where: { id: tm.matchB }, data: { umpireUserId: umpA.id } });
    await confirm(cookies.umpA, tm.matchB).then((r) => expect(r.status).toBe(200));
    expect((await row(tm.matchB)).umpireUserId).toBe(umpA.id);
    await reopen(cookies.chief, tm.matchB).then((r) => expect(r.status).toBe(200));
    expect((await row(tm.matchB)).umpireUserId).toBeNull();
  });

  it('refuses a chief referee forced reopen, lets ADMIN force it and clears amend tracking of reset matches', async () => {
    await confirm(cookies.operator, tm.matchA).then((r) => expect(r.status).toBe(200));
    await confirm(cookies.operator, tm.matchB).then((r) => expect(r.status).toBe(200));
    const ready = await row(semi);
    expect([ready.side1EntryId, ready.side2EntryId].every(Boolean)).toBe(true);
    await confirm(cookies.operator, semi).then((r) => expect(r.status).toBe(200));
    await amend(cookies.operator, semi).then((r) => expect(r.status).toBe(200));
    expect((await row(semi)).amendedById).toBe(operator.id);

    const blocked = await reopen(cookies.chief, tm.matchA);
    expect([blocked.status, blocked.body.error.code]).toEqual([409, 'REOPEN_BLOCKED']);
    const forced = await reopen(cookies.chief, tm.matchA, { force: true, expectedBlockingIds: [semi] });
    expect([forced.status, forced.body.error.code]).toEqual([403, 'FORCE_REOPEN_ADMIN_ONLY']);
    expect((await row(semi)).status).toBe('OFFICIAL');

    const ok = await reopen(cookies.admin, tm.matchA, { force: true, expectedBlockingIds: [semi] });
    expect(ok.status).toBe(200);
    expect(await row(semi)).toMatchObject({ status: 'SCHEDULED', amendedAt: null, amendedById: null });
  });

  it('keeps reopen away from the results operator', async () => {
    const res = await reopen(cookies.operator, tm.matchB);
    expect(res.status).toBe(403);
    expect((await row(tm.matchB)).status).toBe('OFFICIAL');
  });
});
