import type { UserRoleName } from '@kamito/shared';
import type { AuthTestKit, TestUser } from './auth-test-kit.js';
import { SESSION_DATE, type SchedulingFixture } from './scheduling-fixtures.js';

/** A user with an official role and a recognisable display name. */
export async function createUmpire(
  kit: AuthTestKit,
  name: string,
  role: Extract<UserRoleName, 'UMPIRE' | 'CHIEF_REFEREE'> = 'UMPIRE',
): Promise<TestUser> {
  const user = await kit.createUser({ role });
  await kit.prisma.user.update({ where: { id: user.id }, data: { name } });
  return user;
}

export interface TableMatches {
  sessionId: string;
  tableA: string;
  tableB: string;
  /** Scheduled on table A / table B of the session. */
  matchA: string;
  matchB: string;
}

/** Session with two tables; the first two singles matches of the fixture are scheduled one per table. */
export async function scheduledMatchOnTable(kit: AuthTestKit, sf: SchedulingFixture): Promise<TableMatches> {
  const [tableA, tableB] = sf.tableIds as [string, string];
  const session = await kit.prisma.eventSession.create({
    data: {
      eventId: sf.fx.eventId,
      venueId: sf.venueId,
      date: new Date(`${SESSION_DATE}T00:00:00Z`),
      code: 'S01',
      startTime: new Date('1970-01-01T02:00:00Z'),
      tables: { create: [{ tableId: tableA, order: 0 }, { tableId: tableB, order: 1 }] },
    },
  });
  const a = sf.singles[0]!;
  const b = sf.singles[1]!;
  await kit.prisma.match.update({ where: { id: a.id }, data: { sessionId: session.id, tableId: tableA } });
  await kit.prisma.match.update({ where: { id: b.id }, data: { sessionId: session.id, tableId: tableB } });
  return { sessionId: session.id, tableA, tableB, matchA: a.id, matchB: b.id };
}

/** Direct write: the admin route that sets a table umpire belongs to a later phase. */
export async function setTableUmpire(
  kit: AuthTestKit,
  sessionId: string,
  tableId: string,
  userId: string | null,
): Promise<void> {
  await kit.prisma.eventSessionTable.update({
    where: { sessionId_tableId: { sessionId, tableId } },
    data: { umpireUserId: userId },
  });
}
