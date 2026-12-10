import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { MIN, setupForecastWorld, type ForecastWorld } from './support/forecast-world.js';
import { publicGet } from './support/public-api-kit.js';

type Card = { matchNo: number; scheduledAt: string | null; forecast?: { at: string; early: boolean } };

describe('live forecast: display-only, behind schedule.liveForecast (real Postgres)', () => {
  let kit: AuthTestKit;
  let w: ForecastWorld;
  let matchC: string;
  let scheduledC: Date;
  const secret = () => process.env.SSR_INTERNAL_SECRET!;
  const adminList = async () => (await kit.get(`${API}/events/${w.sf.fx.eventId}/matches?filter[sessionId]=${w.tm.sessionId}`, w.adminCookie).expect(200)).body.data as (Card & { id: string })[];
  const schedule = async () => (await publicGet(kit, secret(), `events/${w.slug}/schedule`).expect(200)).body.data.sessions.flatMap((s: { tables: { matches: Card[] }[] }) => s.tables.flatMap((t) => t.matches)) as Card[];
  const upcoming = async () => (await publicGet(kit, secret(), `events/${w.slug}/matches?state=upcoming`).expect(200)).body.data.items as Card[];
  const detail = async (id: string) => (await publicGet(kit, secret(), `events/${w.slug}/matches/${w.matchNoOf.get(id)}`).expect(200)).body.data as Card;
  const strip = <T extends object>(rows: T[]) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'forecast')));
  const noForecast = (value: unknown) => expect(JSON.stringify(value)).not.toContain('"forecast"');

  beforeAll(async () => {
    // Keep the date/time fixture in one daytime window in the event timezone. CI can run
    // around local midnight, while sessions intentionally store a date plus wall-clock times.
    vi.setSystemTime(new Date('2099-05-01T04:00:00.000Z'));
    kit = await AuthTestKit.start();
    w = await setupForecastWorld(kit);
    matchC = w.matchC;
    // A runs over its estimate (10 min planned, started 40 min ago); C was published 20 min ago and is still waiting.
    scheduledC = new Date(Date.now() - 20 * MIN);
    await w.patch(w.tm.matchA, { status: 'LIVE', startedAt: new Date(Date.now() - 40 * MIN), scheduledAt: new Date(Date.now() - 40 * MIN), estimatedMinutesOverride: 10 });
    await w.patch(matchC, { scheduledAt: scheduledC });
    await w.patch(w.matchD, { scheduledAt: new Date(Date.now() + 25 * MIN) });
  }, 180_000);

  // Restore the session after cases that move it to another date or time window.
  beforeEach(async () => {
    await w.alignToday();
  });

  afterAll(async () => {
    try {
      await w?.cleanupSwitch();
      await w?.sf.cleanup();
      await kit?.close();
    } finally {
      vi.useRealTimers();
    }
  }, 120_000);

  it('setting off: no forecast key on any read', async () => {
    await w.cleanupSwitch();
    noForecast(await adminList());
    noForecast(await schedule());
    noForecast(await upcoming());
    noForecast(await detail(matchC));
  });

  it('setting on: the late LIVE match pushes the next one to now; published times are untouched', async () => {
    const off = { admin: strip(await adminList()), pub: strip(await schedule()), detail: strip([await detail(matchC)]) };
    await w.setSwitch(true);
    const t0 = Date.now();
    const c = (await adminList()).find((m) => m.id === matchC)!;
    expect(c.forecast?.early).toBe(false);
    expect(Date.parse(c.forecast!.at)).toBeGreaterThanOrEqual(t0 - 1000);
    expect(Date.parse(c.forecast!.at)).toBeLessThan(Date.now() + MIN);
    expect(c.scheduledAt).toBe(scheduledC.toISOString());
    // D follows C: its forecast is at least C's end (now + C's planned minutes), never before its published time
    const d = (await adminList()).find((m) => m.id === w.matchD)!;
    expect(Date.parse(d.forecast!.at)).toBeGreaterThanOrEqual(Date.parse(d.scheduledAt!));
    // the LIVE match itself and the other table's SCHEDULED match: forecast only on SCHEDULED
    expect((await adminList()).find((m) => m.id === w.tm.matchA)!.forecast).toBeUndefined();
    // on = off plus the forecast keys, nothing else changes
    expect(strip(await adminList())).toEqual(off.admin);
    expect(strip(await schedule())).toEqual(off.pub);
    expect(strip([await detail(matchC)])).toEqual(off.detail);
  });

  it('the public schedule, upcoming list and detail carry the same forecast', async () => {
    const no = w.matchNoOf.get(matchC)!;
    const fromAdmin = (await adminList()).find((m) => m.id === matchC)!.forecast!;
    for (const card of [(await schedule()).find((m) => m.matchNo === no)!, (await upcoming()).find((m) => m.matchNo === no)!, await detail(matchC)]) {
      expect(card.forecast?.early).toBe(false);
      expect(Math.abs(Date.parse(card.forecast!.at) - Date.parse(fromAdmin.at))).toBeLessThan(5000);
    }
  });

  it('a table delay shifts the forecast of that table only and never scheduledAt', async () => {
    const before = await kit.prisma.match.findMany({ where: { sessionId: w.tm.sessionId }, select: { id: true, scheduledAt: true }, orderBy: { id: 'asc' } });
    const d0 = Date.parse((await adminList()).find((m) => m.id === w.matchD)!.forecast!.at);
    await kit.write('put', `${API}/events/${w.sf.fx.eventId}/sessions/${w.tm.sessionId}/tables/${w.tm.tableA}/delay`, w.adminCookie, { delayMinutes: 90 }).expect(200);
    const d1 = Date.parse((await adminList()).find((m) => m.id === w.matchD)!.forecast!.at);
    expect(d1).toBeGreaterThan(d0);
    expect(await kit.prisma.match.findMany({ where: { sessionId: w.tm.sessionId }, select: { id: true, scheduledAt: true }, orderBy: { id: 'asc' } })).toEqual(before);
    await kit.write('put', `${API}/events/${w.sf.fx.eventId}/sessions/${w.tm.sessionId}/tables/${w.tm.tableA}/delay`, w.adminCookie, { delayMinutes: 0 }).expect(200);
  });

  it('finishing the LIVE match early frees the table: the next match may start early, published time unchanged', async () => {
    await w.patch(w.tm.matchA, { startedAt: new Date(Date.now() - 5 * MIN) });
    await w.patch(matchC, { scheduledAt: new Date(Date.now() + 120 * MIN) });
    await kit.write('post', `${API}/matches/${w.tm.matchA}/finish`, w.adminCookie, {}).expect(200);
    const c = (await adminList()).find((m) => m.id === matchC)!;
    expect(c.forecast?.early).toBe(true);
    expect(Date.parse(c.forecast!.at)).toBeLessThan(Date.parse(c.scheduledAt!));
    expect(Date.parse(c.forecast!.at)).toBeGreaterThanOrEqual(Date.now() - MIN);
  });

  it('a session of another day has no forecast', async () => {
    await kit.prisma.eventSession.update({ where: { id: w.tm.sessionId }, data: { date: new Date('2099-04-30T00:00:00Z') } });
    noForecast(await adminList());
    noForecast(await schedule());
  });

  it('a session that has already ended keeps the published times; a running one moves a late match to now', async () => {
    await w.setSwitch(true);
    await w.patch(w.tm.matchA, { status: 'SCHEDULED', startedAt: null, finishedAt: null, officialAt: null, scheduledAt: new Date(Date.now() - 40 * MIN) });
    await w.patch(matchC, { scheduledAt: scheduledC });
    await kit.prisma.eventSession.update({ where: { id: w.tm.sessionId }, data: { startTime: new Date(Date.now() - 180 * MIN), endTime: new Date(Date.now() - 60 * MIN) } });
    const ended = (await adminList()).find((m) => m.id === matchC)!;
    expect(ended.forecast?.at).toBe(scheduledC.toISOString());
    await kit.prisma.eventSession.update({ where: { id: w.tm.sessionId }, data: { endTime: new Date(Date.now() + 60 * MIN) } });
    const running = (await adminList()).find((m) => m.id === matchC)!;
    expect(Date.parse(running.forecast!.at)).toBeGreaterThanOrEqual(Date.now() - MIN);
  });
});
