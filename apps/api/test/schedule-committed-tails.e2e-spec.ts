import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js'; // first: the services below pull bootstrap-app (import-order gotcha from P36a)
import { AuditService } from '../src/common/audit/audit.service.js';
import { ScheduleConflictService } from '../src/modules/scheduling/schedule-conflict.service.js';
import { PUBLIC_REFRESH_DELAYED } from '../src/modules/revalidation/revalidation-enqueue.service.js';
import { API } from './support/entries-fixtures.js';
import { createSchedulingFixture, SESSION_DATE, type SchedulingFixture } from './support/scheduling-fixtures.js';

/** Schedule and session writes through the committed-write runner: the response view comes from the committing transaction. */
describe('schedule and session post-commit tails (real Postgres + Redis)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let sf: SchedulingFixture;
  let sessionId: string;
  const sessionsUrl = () => `${API}/events/${sf.fx.eventId}/sessions`;
  const match = (id: string) => kit.prisma.match.findUniqueOrThrow({ where: { id } });
  const place = async (matchId: string, orderInSession: number) =>
    kit.write('patch', `${API}/matches/${matchId}/schedule`, admin, { sessionId, tableId: sf.tableIds[0], orderInSession, expectedScheduleVersion: (await match(matchId)).scheduleVersion });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    sf = await createSchedulingFixture(kit, admin);
    const created = await kit.write('post', sessionsUrl(), admin, { code: 'TL', date: SESSION_DATE, startTime: '08:00', endTime: '18:00', venueId: sf.venueId, tableIds: sf.tableIds }).expect(201);
    sessionId = created.body.data.id;
  }, 180_000);

  afterEach(() => vi.restoreAllMocks());

  afterAll(async () => {
    if (!kit) return;
    await sf?.cleanup();
    await kit.close();
  }, 60_000);

  it('schedule: a post-commit conflict read that would fail does not turn the committed write into a 500 (the view is read in the transaction)', async () => {
    const target = sf.singles[0]!;
    const conflicts = kit.app.get(ScheduleConflictService);
    const original = conflicts.forEvent.bind(conflicts);
    // Fault injection on a non-DB seam: a read without the transaction client behaves like a pool timeout; DB and Redis stay real.
    vi.spyOn(conflicts, 'forEvent').mockImplementation((eventId, client) => (client ? original(eventId, client) : Promise.reject(new Error('simulated pool timeout'))));
    const res = await place(target.id, 1);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ id: target.id, sessionId, orderInSession: 1, conflicts: [] });
    expect(await match(target.id)).toMatchObject({ sessionId, orderInSession: 1 });
  });

  it('schedule: a failing tag lookup after commit answers 200 with the refresh warning and the schedule stays written', async () => {
    const target = sf.singles[1]!;
    vi.spyOn(kit.prisma.event, 'findUniqueOrThrow').mockRejectedValue(new Error('simulated pool timeout'));
    const res = await place(target.id, 2);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.warnings).toEqual([PUBLIC_REFRESH_DELAYED]);
    expect(await match(target.id)).toMatchObject({ sessionId, orderInSession: 2 });
  });

  it('schedule: a swap returns the occupant id next to the view', async () => {
    const [first, second] = [sf.singles[2]!, sf.singles[3]!];
    expect((await place(first.id, 3)).status).toBe(200);
    expect((await place(second.id, 4)).status).toBe(200);
    const res = await kit.write('patch', `${API}/matches/${first.id}/schedule`, admin, { sessionId, tableId: sf.tableIds[0], orderInSession: 4, expectedScheduleVersion: (await match(first.id)).scheduleVersion, expectedOccupantId: second.id });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.swappedMatchId).toBe(second.id);
    expect(res.body.data.orderInSession).toBe(4);
    expect((await match(second.id)).orderInSession).toBe(3);
  });

  it('session update: a failing tag lookup after commit answers 200 with the refresh warning; the change is committed', async () => {
    vi.spyOn(kit.prisma.event, 'findUniqueOrThrow').mockRejectedValue(new Error('simulated pool timeout'));
    const res = await kit.write('patch', `${sessionsUrl()}/${sessionId}`, admin, { name: 'Renamed in tail test' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ data: { id: sessionId, name: 'Renamed in tail test' }, warnings: [PUBLIC_REFRESH_DELAYED] });
    expect((await kit.prisma.eventSession.findUniqueOrThrow({ where: { id: sessionId } })).name).toBe('Renamed in tail test');
  });

  it('auto-schedule apply: an audit failure inside the transaction rolls back every assignment and answers an error, not a partial success', async () => {
    const preview = (await kit.write('post', `${API}/events/${sf.fx.eventId}/auto-schedule/preview`, admin, { sessionIds: [sessionId] }).expect(200)).body.data;
    expect(preview.assignments.length).toBeGreaterThan(0);
    const before = await kit.prisma.match.count({ where: { eventId: sf.fx.eventId, sessionId } });
    vi.spyOn(kit.app.get(AuditService), 'recordMany').mockRejectedValue(new Error('simulated audit failure'));
    const res = await kit.write('post', `${API}/events/${sf.fx.eventId}/auto-schedule/apply`, admin, { sessionIds: [sessionId], expectedFingerprint: preview.fingerprint });
    expect(res.status).toBe(500);
    expect(await kit.prisma.match.count({ where: { eventId: sf.fx.eventId, sessionId } })).toBe(before);
    vi.restoreAllMocks();
    const applied = await kit.write('post', `${API}/events/${sf.fx.eventId}/auto-schedule/apply`, admin, { sessionIds: [sessionId], expectedFingerprint: preview.fingerprint }).expect(200);
    expect(applied.body.data.assignments.length).toBe(preview.assignments.length);
  });
});
