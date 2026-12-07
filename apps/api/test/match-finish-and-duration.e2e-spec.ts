import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { MIN, setupForecastWorld, type ForecastWorld } from './support/forecast-world.js';

describe('finish time, per-match duration, table delay and session presets (real Postgres)', () => {
  let kit: AuthTestKit;
  let w: ForecastWorld;
  const row = (id: string) => kit.prisma.match.findUniqueOrThrow({ where: { id } });
  const audit = (entityId: string, action: string) => kit.prisma.auditLog.findMany({ where: { entityId, action } });
  const finish = (id: string, cookie = w.adminCookie) => kit.write('post', `${API}/matches/${id}/finish`, cookie, {});
  const unfinish = (id: string, cookie = w.adminCookie) => kit.write('delete', `${API}/matches/${id}/finish`, cookie);
  const duration = (id: string, body: object, cookie = w.adminCookie) => kit.write('put', `${API}/matches/${id}/duration`, cookie, body);
  const delay = (tableId: string, body: object, cookie = w.adminCookie) => kit.write('put', `${API}/events/${w.sf.fx.eventId}/sessions/${w.tm.sessionId}/tables/${tableId}/delay`, cookie, body);

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    w = await setupForecastWorld(kit);
  }, 180_000);

  afterAll(async () => {
    await w?.sf.cleanup();
    await kit?.close();
  }, 120_000);

  it('finish needs a LIVE match', async () => {
    expect((await finish(w.tm.matchA)).status).toBe(409);
    expect((await unfinish(w.tm.matchA)).status).toBe(409);
  });

  it('finish is idempotent, audited once, never bumps the version; un-finish clears', async () => {
    await w.patch(w.tm.matchA, { status: 'LIVE', startedAt: new Date(Date.now() - 10 * MIN) });
    const version = (await row(w.tm.matchA)).version;
    const first = await finish(w.tm.matchA).expect(200);
    expect(first.body.data.finishedAt).not.toBeNull();
    const stamp = (await row(w.tm.matchA)).finishedAt!;
    await finish(w.tm.matchA).expect(200);
    expect((await row(w.tm.matchA)).finishedAt).toEqual(stamp);
    expect((await row(w.tm.matchA)).version).toBe(version);
    expect(await audit(w.tm.matchA, 'match.finish')).toHaveLength(1);
    const cleared = await unfinish(w.tm.matchA).expect(200);
    expect(cleared.body.data.finishedAt).toBeNull();
    await unfinish(w.tm.matchA).expect(200);
    expect(await audit(w.tm.matchA, 'match.unfinish')).toHaveLength(1);
  });

  it('an umpire finishes only the match of their own table', async () => {
    const other = await finish(w.tm.matchA, w.cookieB);
    expect(other.status).toBe(403);
    expect(other.body.error.code).toBe('MATCH_NOT_ASSIGNED');
    await finish(w.tm.matchA, w.cookieA).expect(200);
    await unfinish(w.tm.matchA, w.cookieA).expect(200);
  });

  it('un-start clears finishedAt; the deciding game stamps it and a take-back clears it', async () => {
    await finish(w.tm.matchA).expect(200);
    await kit.write('post', `${API}/matches/${w.tm.matchA}/un-start`, w.adminCookie, { expectedVersion: (await row(w.tm.matchA)).version }).expect(200);
    expect(await row(w.tm.matchA)).toMatchObject({ status: 'SCHEDULED', finishedAt: null });

    const save = async (games: { score1: number; score2: number }[]) =>
      kit.write('post', `${API}/matches/${w.tm.matchA}/save-progress`, w.adminCookie, { expectedVersion: (await row(w.tm.matchA)).version, games }).expect(200);
    const won = Array.from({ length: w.need }, () => ({ score1: w.target, score2: 0 }));
    await save(won.slice(0, -1));
    expect((await row(w.tm.matchA)).finishedAt).toBeNull();
    await save(won);
    const decided = await row(w.tm.matchA);
    expect(decided.status).toBe('LIVE');
    expect(decided.finishedAt).not.toBeNull();
    await save(won.slice(0, -1));
    expect((await row(w.tm.matchA)).finishedAt).toBeNull();
  });

  it('duration override re-times the later matches, bumps scheduleVersion; stale and out-of-range are refused', async () => {
    await w.patch(w.tm.matchA, { status: 'SCHEDULED', startedAt: null });
    const a = await row(w.tm.matchA);
    await duration(w.tm.matchA, { expectedScheduleVersion: a.scheduleVersion, minutes: 45 }).expect(200);
    const [aNow, cNow] = [await row(w.tm.matchA), await row(w.matchC)];
    expect(aNow).toMatchObject({ estimatedMinutesOverride: 45, scheduleVersion: a.scheduleVersion + 1 });
    expect(cNow.scheduledAt!.getTime() - aNow.scheduledAt!.getTime()).toBe(45 * MIN);
    expect(await audit(w.tm.matchA, 'match.duration.set')).toHaveLength(1);

    const stale = await duration(w.tm.matchA, { expectedScheduleVersion: a.scheduleVersion, minutes: 20 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('SCHEDULE_VERSION_CONFLICT');
    for (const minutes of [0, 601, 1.5, 'x']) {
      const bad = await duration(w.tm.matchA, { expectedScheduleVersion: aNow.scheduleVersion, minutes });
      expect(bad.status).toBe(422);
      expect(bad.body.error.fields.minutes).toEqual(expect.any(String));
    }
    await duration(w.tm.matchA, { expectedScheduleVersion: aNow.scheduleVersion, minutes: null }).expect(200);
    const back = await row(w.matchC);
    expect((await row(w.tm.matchA)).estimatedMinutesOverride).toBeNull();
    expect(back.scheduledAt!.getTime() - (await row(w.tm.matchA)).scheduledAt!.getTime()).toBeLessThan(45 * MIN);
  });

  it('duration is for planners and for matches not yet played', async () => {
    const a = await row(w.tm.matchA);
    expect((await duration(w.tm.matchA, { expectedScheduleVersion: a.scheduleVersion, minutes: 30 }, w.operatorCookie)).status).toBe(403);
    await w.patch(w.tm.matchA, { status: 'LIVE', startedAt: new Date() });
    expect((await duration(w.tm.matchA, { expectedScheduleVersion: a.scheduleVersion, minutes: 30 })).status).toBe(409);
  });

  it('a voided match can neither be finished nor given its own duration', async () => {
    await w.patch(w.matchD, { status: 'LIVE', startedAt: new Date(), isVoided: true });
    expect((await finish(w.matchD)).status).toBe(409);
    await w.patch(w.matchD, { status: 'SCHEDULED', startedAt: null });
    const d = await row(w.matchD);
    expect((await duration(w.matchD, { expectedScheduleVersion: d.scheduleVersion, minutes: 30 })).status).toBe(409);
    await w.patch(w.matchD, { isVoided: false });
  });

  it('table delay: 0..240, desk roles only, table must belong to the session', async () => {
    const bad = await delay(w.tm.tableA, { delayMinutes: 241 });
    expect(bad.status).toBe(422);
    expect(bad.body.error.fields.delayMinutes).toEqual(expect.any(String));
    expect((await delay(w.tm.tableA, { delayMinutes: -1 })).status).toBe(422);
    await delay(w.tm.tableA, { delayMinutes: 15 }, w.operatorCookie).expect(200);
    expect((await kit.prisma.eventSessionTable.findUniqueOrThrow({ where: { sessionId_tableId: { sessionId: w.tm.sessionId, tableId: w.tm.tableA } } })).delayMinutes).toBe(15);
    expect((await delay(w.tm.tableA, { delayMinutes: 5 }, w.cookieA)).status).toBe(403);
    const other = await kit.prisma.venueTable.findFirstOrThrow({ where: { venueId: w.sf.venueId, id: { notIn: [w.tm.tableA, w.tm.tableB] } } });
    expect((await delay(other.id, { delayMinutes: 5 })).status).toBe(404);
    await delay(w.tm.tableA, { delayMinutes: 0 }).expect(200);
    expect(await audit(w.tm.sessionId, 'session.table.delay.set')).toHaveLength(2);
  });

  it('presets come from the settings', async () => {
    const read = async () => (await kit.get(`${API}/session-presets`, w.adminCookie).expect(200)).body.data as { key: string; name: string; startTime: string; codeSuffix: string }[];
    expect((await read()).map((p) => [p.key, p.name, p.startTime, p.codeSuffix])).toEqual([['MORNING', 'Sáng', '07:30', 'SANG'], ['AFTERNOON', 'Chiều', '13:30', 'CHIEU'], ['EVENING', 'Tối', '18:00', 'TOI']]);
    const key = 'schedule.sessionPreset.morning';
    try {
      await kit.prisma.appSetting.upsert({ where: { key }, create: { key, value: '06:45' }, update: { value: '06:45' } });
      expect((await read())[0]!.startTime).toBe('06:45');
    } finally {
      await kit.prisma.appSetting.deleteMany({ where: { key } });
    }
  });
});
