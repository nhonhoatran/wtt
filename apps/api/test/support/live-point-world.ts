import type { LiveScoringMode } from '@kamito/shared';
import type { AuthTestKit, TestUser } from './auth-test-kit.js';
import { API } from './entries-fixtures.js';
import { createUmpire, scheduledMatchOnTable, setTableUmpire, type TableMatches } from './officials-fixtures.js';
import { createSchedulingFixture, type SchedulingFixture } from './scheduling-fixtures.js';

/** An event with scheduled singles matches, two umpires (one per table), a desk operator and an admin. */
export interface LiveWorld {
  sf: SchedulingFixture;
  tm: TableMatches;
  slug: string;
  admin: TestUser;
  adminCookie: string;
  operatorCookie: string;
  umpA: TestUser;
  cookieA: string;
  cookieB: string;
  /** Two more round-one matches, both on table A. */
  matchC: string;
  matchD: string;
  matchNoOf: Map<string, number>;
  target: number;
  need: number;
  mode: (value: LiveScoringMode) => Promise<unknown>;
}

export async function setupLiveWorld(kit: AuthTestKit, initialMode: LiveScoringMode): Promise<LiveWorld> {
  const admin = await kit.createUser({ role: 'ADMIN' });
  const adminCookie = await kit.signIn(admin);
  const operatorCookie = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
  const sf = await createSchedulingFixture(kit, adminCookie);
  const tm = await scheduledMatchOnTable(kit, sf);
  const [matchC, matchD] = sf.singles.filter((s) => s.id !== tm.matchA && s.id !== tm.matchB).map((s) => s.id) as [string, string];
  for (const id of [matchC, matchD]) await kit.prisma.match.update({ where: { id }, data: { sessionId: tm.sessionId, tableId: tm.tableA } });
  const matchNoOf = new Map((await kit.prisma.match.findMany({ where: { eventId: sf.fx.eventId }, select: { id: true, matchNo: true } })).map((m) => [m.id, m.matchNo]));
  const umpA = await createUmpire(kit, 'Ump A');
  const umpB = await createUmpire(kit, 'Ump B');
  const [cookieA, cookieB] = [await kit.signIn(umpA), await kit.signIn(umpB)];
  await setTableUmpire(kit, tm.sessionId, tm.tableA, umpA.id);
  await setTableUmpire(kit, tm.sessionId, tm.tableB, umpB.id);
  const event = await kit.prisma.event.update({ where: { id: sf.fx.eventId }, data: { publishStatus: 'PUBLISHED', liveScoringMode: initialMode } });
  const format = (await kit.get(`${API}/matches/${tm.matchA}`, cookieA).expect(200)).body.data.format;
  return {
    sf, tm, slug: event.slug, admin, adminCookie, operatorCookie, umpA, cookieA, cookieB, matchC, matchD, matchNoOf,
    target: format.pointsPerGame,
    need: Math.ceil(format.bestOf / 2),
    mode: (value) => kit.prisma.event.update({ where: { id: sf.fx.eventId }, data: { liveScoringMode: value } }),
  };
}
