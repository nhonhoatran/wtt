import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { createSchedulingFixture, SESSION_DATE, type SchedulingFixture } from './support/scheduling-fixtures.js';

describe('results list order (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let sf: SchedulingFixture;
  let sessionId: string;
  let t1: string;
  let t2: string;
  /** Match numbers rise a < b < c < d; slots: a T1#1 09:00, b T1#2 09:20, c T2#1 09:40, d T2#2 10:00 (the clock runs against the turn numbers). */
  let ids: { a: string; b: string; c: string; d: string };

  const list = async (query: string) => {
    const res = await kit.get(`${API}/events/${sf.fx.eventId}/matches?${query}`, admin).expect(200);
    const names = Object.fromEntries(Object.entries(ids).map(([name, id]) => [id, name]));
    return { ...res.body, order: (res.body.data as { id: string }[]).map((row) => names[row.id]).join('') };
  };

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    sf = await createSchedulingFixture(kit, admin);
    [t1, t2] = [sf.tableIds[0]!, sf.tableIds[1]!];
    const created = await kit.write('post', `${API}/events/${sf.fx.eventId}/sessions`, admin, { code: 'S01', date: SESSION_DATE, startTime: '08:00', venueId: sf.venueId, tableIds: [t1, t2] }).expect(201);
    sessionId = created.body.data.id;
    const [a, b, c, d] = sf.singles.toSorted((x, y) => x.matchNo - y.matchNo).slice(0, 4);
    ids = { a: a!.id, b: b!.id, c: c!.id, d: d!.id };
    const slots = [
      [ids.a, t1, 1, '2099-05-01T02:00:00.000Z'],
      [ids.b, t1, 2, '2099-05-01T02:20:00.000Z'],
      [ids.c, t2, 1, '2099-05-01T02:40:00.000Z'],
      [ids.d, t2, 2, '2099-05-01T03:00:00.000Z'],
    ] as const;
    for (const [id, tableId, orderInSession, scheduledAt] of slots) {
      await kit.prisma.match.update({ where: { id }, data: { sessionId, tableId, orderInSession, scheduledAt: new Date(scheduledAt) } });
    }
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    await sf?.cleanup();
    await kit.close();
  }, 60_000);

  it('keeps play order (turn, then match number) for the grid when no sort is given', async () => {
    expect((await list(`filter[sessionId]=${sessionId}`)).order).toBe('acbd');
  });

  it('honours sort=scheduledAt:asc inside a session', async () => {
    expect((await list(`filter[sessionId]=${sessionId}&sort=scheduledAt:asc`)).order).toBe('abcd');
    expect((await list(`filter[sessionId]=${sessionId}&sort=scheduledAt:desc`)).order).toBe('dcba');
  });

  it('orders one table of a session by turn', async () => {
    expect((await list(`filter[sessionId]=${sessionId}&filter[tableId]=${t2}&sort=orderInSession:asc`)).order).toBe('cd');
  });

  it('pages a table-only list by time, so page 2 of size 1 is its second match', async () => {
    const page = await list(`filter[tableId]=${t1}&sort=scheduledAt:asc&pageSize=1&page=2`);
    expect(page.order).toBe('b');
    expect(page.total).toBe(2);
  });

  it('still returns a whole session unpaged whatever page and size are asked', async () => {
    const whole = await list(`filter[sessionId]=${sessionId}&sort=scheduledAt:asc&pageSize=1&page=2`);
    expect(whole.order).toBe('abcd');
    expect(whole.total).toBe(4);
    expect(whole.truncated).toBe(false);
  });

  it('computes conflicts for the grid shape and skips them with include=none', async () => {
    const grid = await list(`filter[sessionId]=${sessionId}`);
    expect(grid.data.every((row: object) => 'conflicts' in row)).toBe(true);
    const results = await list(`filter[sessionId]=${sessionId}&sort=scheduledAt:asc&include=none`);
    expect(results.order).toBe('abcd');
    expect(results.data.some((row: object) => 'conflicts' in row)).toBe(false);
  });

  it('refuses a sort field that is not whitelisted', async () => {
    await kit.get(`${API}/events/${sf.fx.eventId}/matches?filter[sessionId]=${sessionId}&sort=version:asc`, admin).expect(400);
  });
});
