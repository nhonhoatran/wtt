import { permissionsFor, SSR_SECRET_HEADER } from '@kamito/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { effectiveUmpireId, effectiveUmpires, umpireMatchWhere } from '../src/modules/officials/effective-umpire.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { createUmpire, scheduledMatchOnTable, setTableUmpire, type TableMatches } from './support/officials-fixtures.js';
import { createSchedulingFixture, type SchedulingFixture } from './support/scheduling-fixtures.js';

describe('officials roles, effective umpire and chief referee field (real Postgres)', () => {
  let kit: AuthTestKit;
  let adminCookie: string;
  let sf: SchedulingFixture;
  let tm: TableMatches;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    sf = await createSchedulingFixture(kit, adminCookie);
    tm = await scheduledMatchOnTable(kit, sf);
  });

  // A failure in the middle of a test must not leave umpire assignments behind for the next one.
  afterEach(async () => {
    await kit.prisma.eventSessionTable.updateMany({ where: { sessionId: tm.sessionId }, data: { umpireUserId: null } });
    await kit.prisma.match.updateMany({ where: { eventId: sf.fx.eventId }, data: { umpireUserId: null, status: 'SCHEDULED' } });
  });

  afterAll(async () => {
    await sf?.cleanup();
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: createdUserIds } } });
    await kit.prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await kit.close();
  });

  it.each(['UMPIRE', 'CHIEF_REFEREE'] as const)('ADMIN creates a %s who signs in with the matrix permissions', async (role) => {
    const email = `off-${role.toLowerCase()}-${sf.fx.tag}@test.kamito.local`;
    const created = await kit.write('post', `${API}/users`, adminCookie, { email, name: `Official ${role}`, role }).expect(201);
    createdUserIds.push(created.body.data.user.id);
    expect(created.body.data.user.role).toBe(role);
    const cookie = await kit.signIn({ email, password: created.body.data.tempPassword });
    const me = await kit.get(`${API.replace('/admin', '')}/auth/me`, cookie).expect(200);
    expect(me.body.data.role).toBe(role);
    expect([...me.body.data.permissions].sort()).toEqual([...permissionsFor(role)].sort());
  });

  it('UMPIRE is refused the ADMIN-only routes', async () => {
    const umpire = await createUmpire(kit, 'Ump Denied');
    const cookie = await kit.signIn(umpire);
    await kit.get(`${API}/users`, cookie).expect(403);
    await kit.get(`${API}/settings`, cookie).expect(403);
  });

  it('UMPIRE starts and confirms only an own match and cannot check in', async () => {
    const umpire = await createUmpire(kit, 'Ump Scoped');
    const cookie = await kit.signIn(umpire);
    await kit.get(`${API}/events/${sf.fx.eventId}/matches`, cookie).expect(200);
    await setTableUmpire(kit, tm.sessionId, tm.tableA, umpire.id);
    const denied = await kit.write('post', `${API}/matches/${tm.matchB}/start`, cookie, { expectedVersion: 0 }).expect(403);
    expect(denied.body.error.code).toBe('MATCH_NOT_ASSIGNED');
    const noGames = await kit.write('post', `${API}/matches/${tm.matchB}/confirm`, cookie, { expectedVersion: 0, resultType: 'NORMAL', games: [] }).expect(403);
    expect(noGames.body.error.code).toBe('MATCH_NOT_ASSIGNED');
    await kit.write('post', `${API}/matches/${tm.matchA}/start`, cookie, { expectedVersion: 0 }).expect(200);
    const checkIn = await kit.write('post', `${API}/events/${sf.fx.eventId}/players/${sf.sharedPlayer.id}/check-in`, cookie, { present: true }).expect(403);
    expect(checkIn.body.error.code).toBe('CHECK_IN_NOT_ALLOWED');
  });

  it('effectiveUmpires: table umpire, per-match override, OFFICIAL freeze, moved match', async () => {
    const [tableUmp, matchUmp] = [await createUmpire(kit, 'Ump Table'), await createUmpire(kit, 'Ump Match')];
    await setTableUmpire(kit, tm.sessionId, tm.tableA, tableUmp.id);
    const row = (id: string, tableId: string, status: 'SCHEDULED' | 'OFFICIAL' = 'SCHEDULED', umpireUserId: string | null = null) => ({
      id, status, umpireUserId, sessionId: tm.sessionId, tableId,
    });

    let map = await effectiveUmpires(kit.prisma, [row(tm.matchA, tm.tableA), row(tm.matchB, tm.tableB)]);
    expect(map.get(tm.matchA)).toEqual({ id: tableUmp.id, name: 'Ump Table', source: 'TABLE' });
    expect(map.get(tm.matchB)).toBeNull();

    map = await effectiveUmpires(kit.prisma, [row(tm.matchA, tm.tableA, 'SCHEDULED', matchUmp.id)]);
    expect(map.get(tm.matchA)).toEqual({ id: matchUmp.id, name: 'Ump Match', source: 'MATCH' });

    map = await effectiveUmpires(kit.prisma, [row(tm.matchA, tm.tableA, 'OFFICIAL')]);
    expect(map.get(tm.matchA)).toBeNull();
    expect(await effectiveUmpireId(kit.prisma, row(tm.matchA, tm.tableA, 'OFFICIAL', matchUmp.id))).toBe(matchUmp.id);

    // The match moves to table B: it follows that table's umpire, not the old one.
    const other = await createUmpire(kit, 'Ump Other');
    await setTableUmpire(kit, tm.sessionId, tm.tableB, other.id);
    map = await effectiveUmpires(kit.prisma, [row(tm.matchA, tm.tableB)]);
    expect(map.get(tm.matchA)?.id).toBe(other.id);
    expect(await effectiveUmpireId(kit.prisma, row(tm.matchA, tm.tableB))).toBe(other.id);
    await setTableUmpire(kit, tm.sessionId, tm.tableB, null);
    await setTableUmpire(kit, tm.sessionId, tm.tableA, null);
  });

  it('umpireMatchWhere returns exactly the umpire matches', async () => {
    const [mine, theirs] = [await createUmpire(kit, 'Ump Scope'), await createUmpire(kit, 'Ump Rival')];
    await setTableUmpire(kit, tm.sessionId, tm.tableA, mine.id);
    await setTableUmpire(kit, tm.sessionId, tm.tableB, theirs.id);
    const ids = async (userId: string) =>
      (await kit.prisma.match.findMany({ where: { eventId: sf.fx.eventId, ...(await umpireMatchWhere(kit.prisma, userId)) }, select: { id: true } })).map((m) => m.id);
    expect(await ids(mine.id)).toEqual([tm.matchA]);
    expect(await ids(theirs.id)).toEqual([tm.matchB]);

    // A per-match choice replaces the table umpire; an OFFICIAL match only counts its frozen column.
    await kit.prisma.match.update({ where: { id: tm.matchA }, data: { umpireUserId: theirs.id } });
    expect(await ids(mine.id)).toEqual([]);
    expect((await ids(theirs.id)).sort()).toEqual([tm.matchA, tm.matchB].sort());
    await kit.prisma.match.update({ where: { id: tm.matchB }, data: { status: 'OFFICIAL' } });
    expect(await ids(theirs.id)).toEqual([tm.matchA]);
    await kit.prisma.match.update({ where: { id: tm.matchB }, data: { status: 'SCHEDULED' } });
    await kit.prisma.match.update({ where: { id: tm.matchA }, data: { umpireUserId: null } });
    await setTableUmpire(kit, tm.sessionId, tm.tableA, null);
    await setTableUmpire(kit, tm.sessionId, tm.tableB, null);
  });

  it('one person cannot umpire two tables of one session (P2002), many unassigned tables are fine', async () => {
    const ump = await createUmpire(kit, 'Ump Double');
    await setTableUmpire(kit, tm.sessionId, tm.tableA, ump.id);
    await expect(setTableUmpire(kit, tm.sessionId, tm.tableB, ump.id)).rejects.toMatchObject({ code: 'P2002' });
    await setTableUmpire(kit, tm.sessionId, tm.tableA, null);
    expect(await kit.prisma.eventSessionTable.count({ where: { sessionId: tm.sessionId, umpireUserId: null } })).toBe(2);
  });

  it('chiefRefereeName: trimmed, empty clears, shown on the admin and public event detail', async () => {
    const eventUrl = `${API}/events/${sf.fx.eventId}`;
    await kit.prisma.event.update({ where: { id: sf.fx.eventId }, data: { publishStatus: 'PUBLISHED', publishedAt: new Date() } });
    const patched = await kit.write('patch', eventUrl, adminCookie, { chiefRefereeName: '  Nguyễn Văn Trọng  ' }).expect(200);
    expect(patched.body.data.chiefRefereeName).toBe('Nguyễn Văn Trọng');
    expect((await kit.get(eventUrl, adminCookie).expect(200)).body.data.chiefRefereeName).toBe('Nguyễn Văn Trọng');
    const slug = patched.body.data.slug as string;
    const pub = () => kit.http.get(`/api/v1/public/events/${slug}`).set(SSR_SECRET_HEADER, process.env.SSR_INTERNAL_SECRET!);
    expect((await pub().expect(200)).body.data.chiefRefereeName).toBe('Nguyễn Văn Trọng');
    const cleared = await kit.write('patch', eventUrl, adminCookie, { chiefRefereeName: '' }).expect(200);
    expect(cleared.body.data.chiefRefereeName).toBeNull();
    expect((await pub().expect(200)).body.data.chiefRefereeName).toBeNull();
  });

  it('chiefRefereeName: NFC-normalised, over-long, NUL and bidi override are refused or fixed', async () => {
    const eventUrl = `${API}/events/${sf.fx.eventId}`;
    const patch = (chiefRefereeName: string) => kit.write('patch', eventUrl, adminCookie, { chiefRefereeName });
    const decomposed = await patch('Nguye\u0302\u0303n').expect(200);
    expect(decomposed.body.data.chiefRefereeName).toBe('Nguyễn');
    const nul = await patch('Tr\u0000ng').expect(422);
    expect(nul.body.error.fields.chiefRefereeName).toBeTruthy();
    const bidi = await patch('Tr\u202eng').expect(422);
    expect(bidi.body.error.fields.chiefRefereeName).toBeTruthy();
    await patch('a'.repeat(201)).expect(422);
    expect((await kit.get(eventUrl, adminCookie).expect(200)).body.data.chiefRefereeName).toBe('Nguyễn');
  });
});
