import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { createUmpire, scheduledMatchOnTable, type TableMatches } from './support/officials-fixtures.js';
import { createSchedulingFixture, type SchedulingFixture } from './support/scheduling-fixtures.js';

describe('officials lookup and umpire assignment (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let chief: string;
  let operator: string;
  let umpireCookie: string;
  let sf: SchedulingFixture;
  let tm: TableMatches;
  let ump: { id: string };
  let locked: { id: string };

  const tableUrl = (tableId: string) => `${API}/events/${sf.fx.eventId}/sessions/${tm.sessionId}/tables/${tableId}/umpire`;
  const setTable = (tableId: string, userId: string | null, cookie = admin) => kit.write('put', tableUrl(tableId), cookie, { userId });
  const setMatch = (matchId: string, userId: string | null, cookie = admin) => kit.write('put', `${API}/matches/${matchId}/umpire`, cookie, { userId });
  const detail = async (id: string) => (await kit.get(`${API}/matches/${id}`, admin).expect(200)).body.data;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    chief = await kit.signIn(await createUmpire(kit, 'Chief Lookup', 'CHIEF_REFEREE'));
    operator = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
    umpireCookie = await kit.signIn(await createUmpire(kit, 'Ump Cookie'));
    ump = await createUmpire(kit, 'Ump Assigned');
    locked = await createUmpire(kit, 'Ump Locked');
    await kit.prisma.user.update({ where: { id: locked.id }, data: { isActive: false } });
    sf = await createSchedulingFixture(kit, admin);
    tm = await scheduledMatchOnTable(kit, sf);
  }, 180_000);

  afterEach(async () => {
    await kit.prisma.eventSessionTable.updateMany({ where: { sessionId: tm.sessionId }, data: { umpireUserId: null } });
    await kit.prisma.match.updateMany({ where: { eventId: sf.fx.eventId }, data: { umpireUserId: null, status: 'SCHEDULED' } });
  });

  afterAll(async () => {
    if (!kit) return;
    await sf?.cleanup();
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: [ump.id, locked.id] } } });
    await kit.close();
  }, 60_000);

  it('lookup: chief referee and operator see active users without e-mails, umpire is refused, locked users are absent', async () => {
    for (const cookie of [chief, operator]) {
      const res = await kit.get(`${API}/officials`, cookie).expect(200);
      const rows = res.body.data as { id: string; name: string; role: string }[];
      expect(rows.find((r) => r.id === ump.id)).toEqual({ id: ump.id, name: 'Ump Assigned', role: 'UMPIRE' });
      expect(rows.some((r) => r.id === locked.id)).toBe(false);
      expect(JSON.stringify(res.body)).not.toContain('@test.kamito.local');
      const rank = ['UMPIRE', 'CHIEF_REFEREE', 'RESULTS_OPERATOR', 'ADMIN'];
      const ranks = rows.map((r) => rank.indexOf(r.role));
      expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    }
    await kit.get(`${API}/officials`, umpireCookie).expect(403);
  });

  it('table umpire: admin and chief referee set and clear, operator is refused, session list and audit show it', async () => {
    const set = await setTable(tm.tableA, ump.id, chief).expect(200);
    expect(set.body.data.tables.find((t: { tableId: string }) => t.tableId === tm.tableA).umpire).toEqual({ id: ump.id, name: 'Ump Assigned' });
    const list = await kit.get(`${API}/events/${sf.fx.eventId}/sessions`, admin).expect(200);
    const tables = list.body.data.find((s: { id: string }) => s.id === tm.sessionId).tables as { tableId: string; umpire: unknown }[];
    expect(tables.find((t) => t.tableId === tm.tableA)?.umpire).toEqual({ id: ump.id, name: 'Ump Assigned' });
    expect(tables.find((t) => t.tableId === tm.tableB)?.umpire).toBeNull();
    expect(await kit.prisma.auditLog.count({ where: { entityId: tm.sessionId, action: 'session.umpire.set' } })).toBe(1);

    await setTable(tm.tableA, ump.id, operator).expect(403);
    await setTable(tm.tableA, null).expect(200);
    expect((await kit.prisma.eventSessionTable.findUniqueOrThrow({ where: { sessionId_tableId: { sessionId: tm.sessionId, tableId: tm.tableA } } })).umpireUserId).toBeNull();
    expect((await detail(tm.matchA)).umpire).toBeNull();
  });

  it('table umpire: same person on a second table is 409 naming the table, locked or unknown user is 422, wrong table is 404', async () => {
    await setTable(tm.tableA, ump.id).expect(200);
    const dup = await setTable(tm.tableB, ump.id).expect(409);
    expect(dup.body.error.code).toBe('UMPIRE_ALREADY_AT_TABLE');
    expect(dup.body.error.message).toBe('Ump Assigned đang làm trọng tài T1 trong buổi này');
    expect((await setTable(tm.tableB, locked.id).expect(422)).body.error.code).toBe('OFFICIAL_INACTIVE');
    await setTable(tm.tableB, 'no-such-user').expect(422);
    await setTable('00000000-0000-4000-8000-000000000000', ump.id).expect(404);
  });

  it('editing the tables of a session keeps the umpire of tables that stay and drops removed ones', async () => {
    const [third, other] = [sf.tableIds[2]!, await createUmpire(kit, 'Ump Third')];
    const patch = (tableIds: string[]) => kit.write('patch', `${API}/events/${sf.fx.eventId}/sessions/${tm.sessionId}`, admin, { tableIds }).expect(200);
    const umpires = async () =>
      (await kit.prisma.eventSessionTable.findMany({ where: { sessionId: tm.sessionId }, orderBy: { order: 'asc' } })).map((r) => [r.tableId, r.umpireUserId]);
    await patch([tm.tableA, tm.tableB, third]);
    await setTable(tm.tableA, ump.id).expect(200);
    await setTable(third, other.id).expect(200);

    await patch([tm.tableB, tm.tableA, third]);
    expect(await umpires()).toEqual([[tm.tableB, null], [tm.tableA, ump.id], [third, other.id]]);
    await patch([tm.tableA, tm.tableB]);
    expect(await umpires()).toEqual([[tm.tableA, ump.id], [tm.tableB, null]]);
    await patch([tm.tableA, tm.tableB, third]);
    expect(await umpires()).toEqual([[tm.tableA, ump.id], [tm.tableB, null], [third, null]]);
    await patch([tm.tableA, tm.tableB]);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: other.id } });
  });

  it('match override: set shows source MATCH, null returns to the table umpire, version is unchanged, audit written', async () => {
    const tableUmp = await createUmpire(kit, 'Ump Of Table');
    await setTable(tm.tableA, tableUmp.id).expect(200);
    const before = await detail(tm.matchA);
    expect(before.umpire).toEqual({ id: tableUmp.id, name: 'Ump Of Table', source: 'TABLE' });

    const set = await setMatch(tm.matchA, ump.id, chief).expect(200);
    expect(set.body.data.umpire).toEqual({ id: ump.id, name: 'Ump Assigned', source: 'MATCH' });
    expect(set.body.data.version).toBe(before.version);
    expect((await detail(tm.matchA)).umpire.source).toBe('MATCH');
    const item = (await kit.get(`${API}/events/${sf.fx.eventId}/matches?pageSize=50`, admin).expect(200)).body.data.find((m: { id: string }) => m.id === tm.matchA);
    expect(item.umpire).toEqual({ id: ump.id, name: 'Ump Assigned', source: 'MATCH' });
    expect(await kit.prisma.auditLog.count({ where: { entityId: tm.matchA, action: 'match.umpire.set' } })).toBe(1);

    const cleared = await setMatch(tm.matchA, null).expect(200);
    expect(cleared.body.data.umpire).toEqual({ id: tableUmp.id, name: 'Ump Of Table', source: 'TABLE' });
    await setMatch(tm.matchA, ump.id, operator).expect(403);
    await setMatch(tm.matchA, locked.id).expect(422);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: tableUmp.id } });
  });

  it('match override is refused once the match is official', async () => {
    await kit.prisma.match.update({ where: { id: tm.matchB }, data: { status: 'OFFICIAL' } });
    const res = await setMatch(tm.matchB, ump.id).expect(409);
    expect(res.body.error.code).toBe('MATCH_STATE_INVALID');
    expect(res.body.error.message).toBe('Trận đã chốt kết quả, không đổi trọng tài');
    expect((await kit.prisma.match.findUniqueOrThrow({ where: { id: tm.matchB } })).umpireUserId).toBeNull();
    await setMatch('00000000-0000-4000-8000-000000000000', ump.id).expect(404);
  });

  it('match override is refused for a voided or BYE match (422)', async () => {
    for (const data of [{ isVoided: true }, { resultType: 'BYE' as const }]) {
      await kit.prisma.match.update({ where: { id: tm.matchB }, data });
      const res = await setMatch(tm.matchB, ump.id).expect(422);
      expect(res.body.error).toMatchObject({ code: 'MATCH_STATE_INVALID', message: 'Trận này không có trọng tài để chỉ định' });
      await kit.prisma.match.update({ where: { id: tm.matchB }, data: { isVoided: false, resultType: null } });
    }
  });

  it('a malformed user id (NUL byte) is a 422 on both routes, not a 500', async () => {
    const bad = 'a\u0000b';
    expect((await setTable(tm.tableA, bad).expect(422)).body.error.code).toBe('OFFICIAL_INACTIVE');
    expect((await setMatch(tm.matchA, bad).expect(422)).body.error.code).toBe('OFFICIAL_INACTIVE');
  });
});
