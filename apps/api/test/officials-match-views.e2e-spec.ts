import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { can } from '@kamito/shared';
import { resolveMatchPeople } from '../src/modules/matches/match-people.js';
import { AuthTestKit, type TestUser } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { createUmpire, scheduledMatchOnTable, setTableUmpire, type TableMatches } from './support/officials-fixtures.js';
import { createSchedulingFixture, type SchedulingFixture } from './support/scheduling-fixtures.js';

describe('umpire and canEnter on match lists, details, schedule responses and sheets (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let adminUser: TestUser;
  let operator: string;
  let sf: SchedulingFixture;
  let tm: TableMatches;
  let u1: TestUser;
  let u2: TestUser;
  let c1: string;
  let c2: string;

  const listUrl = (query = '') => `${API}/events/${sf.fx.eventId}/matches?pageSize=100${query}`;
  const ids = async (cookie: string, query = '') =>
    ((await kit.get(listUrl(query), cookie).expect(200)).body.data as { id: string }[]).map((m) => m.id).sort();

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    adminUser = await kit.createUser({ role: 'ADMIN' });
    admin = await kit.signIn(adminUser);
    operator = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
    [u1, u2] = [await createUmpire(kit, 'Ump One'), await createUmpire(kit, 'Ump Two')];
    [c1, c2] = [await kit.signIn(u1), await kit.signIn(u2)];
    sf = await createSchedulingFixture(kit, admin);
    tm = await scheduledMatchOnTable(kit, sf);
  }, 180_000);

  afterEach(async () => {
    await kit.prisma.eventSessionTable.updateMany({ where: { sessionId: tm.sessionId }, data: { umpireUserId: null } });
    await kit.prisma.match.updateMany({ where: { eventId: sf.fx.eventId }, data: { umpireUserId: null, amendedById: null, amendedAt: null } });
  });

  afterAll(async () => {
    if (!kit) return;
    await sf?.cleanup();
    await kit.close();
  }, 60_000);

  it('an umpire lists only their matches (table and override), also under filter[tableId]; the desk filters by filter[umpireId]', async () => {
    await setTableUmpire(kit, tm.sessionId, tm.tableA, u1.id);
    await setTableUmpire(kit, tm.sessionId, tm.tableB, u2.id);
    expect(await ids(c1)).toEqual([tm.matchA]);
    expect(await ids(c2)).toEqual([tm.matchB]);

    await kit.prisma.match.update({ where: { id: tm.matchB }, data: { umpireUserId: u1.id } });
    expect(await ids(c1)).toEqual([tm.matchA, tm.matchB].sort());
    expect(await ids(c2)).toEqual([]);
    expect(await ids(c2, `&filter[tableId]=${tm.tableB}`)).toEqual([]);
    expect(await ids(c1, `&filter[tableId]=${tm.tableB}`)).toEqual([tm.matchB]);
    // Naming someone else cannot widen an umpire's scope.
    expect(await ids(c2, `&filter[umpireId]=${u1.id}`)).toEqual([]);

    expect(await ids(admin, `&filter[umpireId]=${u1.id}`)).toEqual([tm.matchA, tm.matchB].sort());
    expect(await ids(operator, `&filter[umpireId]=${u2.id}`)).toEqual([]);
    expect((await ids(admin)).length).toBeGreaterThan(2);
    await kit.get(listUrl('&filter[umpireId]=not-an-id'), admin).expect(400);
  });

  it('canEnter: true on own matches for the umpire, false on others, true everywhere for staff (list and detail)', async () => {
    await setTableUmpire(kit, tm.sessionId, tm.tableA, u1.id);
    const own = (await kit.get(`${API}/matches/${tm.matchA}`, c1).expect(200)).body.data;
    // The umpire holds matches.update only once the write rules land (30c); until then ownership alone is not enough.
    const umpireMayWrite = can('UMPIRE', 'matches', 'update');
    expect(own.canEnter).toBe(umpireMayWrite);
    expect(own.umpire).toEqual({ id: u1.id, name: 'Ump One', source: 'TABLE' });
    expect((await kit.get(`${API}/matches/${tm.matchA}`, c2).expect(200)).body.data.canEnter).toBe(false);
    expect((await kit.get(`${API}/matches/${tm.matchB}`, c1).expect(200)).body.data.canEnter).toBe(false);
    expect(((await kit.get(listUrl(), c1).expect(200)).body.data as { canEnter: boolean }[]).every((m) => m.canEnter)).toBe(umpireMayWrite);
    const staff = (await kit.get(listUrl(), operator).expect(200)).body.data as { canEnter: boolean }[];
    expect(staff.length).toBeGreaterThan(2);
    expect(staff.every((m) => m.canEnter)).toBe(true);
  });

  it('moving a match to another table makes it follow that table umpire; an official match keeps its stored umpire', async () => {
    await setTableUmpire(kit, tm.sessionId, tm.tableA, u1.id);
    await setTableUmpire(kit, tm.sessionId, tm.tableB, u2.id);
    const before = await kit.prisma.match.findUniqueOrThrow({ where: { id: tm.matchA } });
    const moved = await kit.write('patch', `${API}/matches/${tm.matchA}/schedule`, admin, { sessionId: tm.sessionId, tableId: tm.tableB, expectedScheduleVersion: before.scheduleVersion }).expect(200);
    expect(moved.body.data.umpire).toEqual({ id: u2.id, name: 'Ump Two', source: 'TABLE' });
    expect(moved.body.data.canEnter).toBe(true);
    expect(moved.body.data).toHaveProperty('amendedBy', null);
    expect(moved.body.data).toHaveProperty('officialBy', null);

    await kit.prisma.match.update({ where: { id: tm.matchA }, data: { status: 'OFFICIAL', umpireUserId: u2.id } });
    await setTableUmpire(kit, tm.sessionId, tm.tableB, null);
    const frozen = (await kit.get(`${API}/matches/${tm.matchA}`, admin).expect(200)).body.data;
    expect(frozen.umpire).toEqual({ id: u2.id, name: 'Ump Two', source: 'MATCH' });
    await kit.prisma.match.update({ where: { id: tm.matchA }, data: { status: 'SCHEDULED' } });
    await kit.write('patch', `${API}/matches/${tm.matchA}/schedule`, admin, { sessionId: tm.sessionId, tableId: tm.tableA, expectedScheduleVersion: before.scheduleVersion + 1 }).expect(200);
  });

  it('schedule response and detail carry amendedBy/amendedAt; resolveMatchPeople names the confirmer of an official match', async () => {
    const at = new Date('2099-05-01T03:00:00.000Z');
    await kit.prisma.match.update({ where: { id: tm.matchA }, data: { amendedById: adminUser.id, amendedAt: at } });
    const admins = await kit.prisma.user.findUniqueOrThrow({ where: { id: adminUser.id }, select: { name: true } });
    const detail = (await kit.get(`${API}/matches/${tm.matchA}`, admin).expect(200)).body.data;
    expect(detail.amendedBy).toEqual({ name: admins.name });
    expect(detail.amendedAt).toBe(at.toISOString());

    const version = (await kit.prisma.match.findUniqueOrThrow({ where: { id: tm.matchA } })).scheduleVersion;
    const res = await kit.write('patch', `${API}/matches/${tm.matchA}/schedule`, admin, { sessionId: tm.sessionId, tableId: tm.tableB, expectedScheduleVersion: version }).expect(200);
    expect(res.body.data.amendedBy).toEqual({ name: admins.name });
    await kit.write('patch', `${API}/matches/${tm.matchA}/schedule`, admin, { sessionId: tm.sessionId, tableId: tm.tableA, expectedScheduleVersion: version + 1 }).expect(200);

    const row = await kit.prisma.match.findUniqueOrThrow({ where: { id: tm.matchA } });
    const people = await resolveMatchPeople(kit.prisma, [{ ...row, status: 'OFFICIAL', officialById: adminUser.id }], { names: true, viewer: null });
    expect(people.get(tm.matchA)).toMatchObject({ officialBy: { name: admins.name }, canEnter: false });
  });

  it('match sheets carry umpireName for assigned tables and null otherwise', async () => {
    await setTableUmpire(kit, tm.sessionId, tm.tableA, u1.id);
    const sheets = (await kit.get(`${API}/events/${sf.fx.eventId}/match-sheets`, admin).expect(200)).body.data.sheets as { matchId: string; umpireName: string | null }[];
    expect(sheets.find((s) => s.matchId === tm.matchA)?.umpireName).toBe('Ump One');
    expect(sheets.find((s) => s.matchId === tm.matchB)?.umpireName).toBeNull();
  });
});
