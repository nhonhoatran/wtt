import { todayInTimezone } from '@kamito/shared';
import type { AuthTestKit } from './auth-test-kit.js';
import { setupLiveWorld, type LiveWorld } from './live-point-world.js';

export const MIN = 60_000;

/** Live world whose session is today (event timezone) with table A queued matchA, matchC, matchD (orders 1..3) and table B matchB. */
export interface ForecastWorld extends LiveWorld {
  timezone: string;
  /** Every id in table A's queue, in play order. */
  queueA: string[];
  /** Moves the session to today in the event timezone again (a run that crosses local midnight must not flake). */
  alignToday: () => Promise<void>;
  setSwitch: (on: boolean) => Promise<void>;
  patch: (id: string, data: Record<string, unknown>) => Promise<unknown>;
  cleanupSwitch: () => Promise<void>;
}

export async function setupForecastWorld(kit: AuthTestKit): Promise<ForecastWorld> {
  const w = await setupLiveWorld(kit, 'GAME');
  const event = await kit.prisma.event.findUniqueOrThrow({ where: { id: w.sf.fx.eventId }, select: { timezone: true } });
  const alignToday = async () => {
    const today = todayInTimezone(event.timezone, new Date());
    await kit.prisma.eventSession.update({ where: { id: w.tm.sessionId }, data: { date: new Date(`${today}T00:00:00Z`), startTime: new Date(Date.now() - 120 * MIN) } });
  };
  await alignToday();
  const queueA = [w.tm.matchA, w.matchC, w.matchD];
  for (const [i, id] of queueA.entries()) await kit.prisma.match.update({ where: { id }, data: { orderInSession: i + 1 } });
  await kit.prisma.match.update({ where: { id: w.tm.matchB }, data: { orderInSession: 1 } });
  const key = 'schedule.liveForecast';
  return {
    ...w,
    timezone: event.timezone,
    queueA,
    alignToday,
    setSwitch: async (on) => {
      await kit.prisma.appSetting.upsert({ where: { key }, create: { key, value: on }, update: { value: on } });
    },
    patch: (id, data) => kit.prisma.match.update({ where: { id }, data }),
    cleanupSwitch: async () => {
      await kit.prisma.appSetting.deleteMany({ where: { key } });
    },
  };
}
