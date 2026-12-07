import { Injectable } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import { todayInTimezone, tournamentSettings, scheduleSettings, type MatchForecast } from '@kamito/shared';
import { instantToHhmm, zonedTimeToInstant } from '../sessions/session-time.js';
import { formatDateOnly } from '../events/date-only.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppSettingsService } from '../settings/app-settings.service.js';
import { DURATION_SELECT, matchDurationMinutes } from './match-duration.js';
import { forecastTable, type ForecastQueueItem } from './schedule-forecast.js';

type Db = Pick<Prisma.TransactionClient, 'eventSession' | 'match'>;

/** Attaches `forecast` to a read model only when there is one, so a switched-off setting leaves payloads byte-identical. */
export const withForecast = <T extends object>(card: T, forecast: MatchForecast | undefined): T & { forecast?: MatchForecast } => (forecast ? { ...card, forecast } : card);

const sessionIdOf = (key: string): string => key.slice(0, key.indexOf(':'));

type SessionWindow = { date: Date; startTime: Date; endTime: Date | null; event: { timezone: string } };

/** Session start <= now <= end in the event timezone; no end time means open-ended. */
function isRunning(s: SessionWindow, now: Date): boolean {
  const day = formatDateOnly(s.date);
  const tz = s.event.timezone;
  if (now < zonedTimeToInstant(day, instantToHhmm(s.startTime, tz), tz)) return false;
  return s.endTime === null || now <= zonedTimeToInstant(day, instantToHhmm(s.endTime, tz), tz);
}

/**
 * Display-only expected start (D6) of the SCHEDULED matches in today's sessions, computed on read; `Match.scheduledAt` is never written.
 * Setting `schedule.liveForecast` off: empty map after one settings query. Other days: no forecast.
 */
@Injectable()
export class ScheduleForecastService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: AppSettingsService,
  ) {}

  async forSessions(sessionIds: readonly string[], db: Db = this.prisma, now: Date = new Date()): Promise<Map<string, MatchForecast>> {
    const out = new Map<string, MatchForecast>();
    const ids = [...new Set(sessionIds)];
    if (ids.length === 0) return out;
    const [enabled, minRestMinutes] = await this.settings.getMany([scheduleSettings.scheduleLiveForecast, tournamentSettings.scheduleMinRestMinutes] as const);
    if (!enabled) return out;
    const sessions = await db.eventSession.findMany({
      where: { id: { in: ids } },
      select: { id: true, date: true, startTime: true, endTime: true, event: { select: { timezone: true } }, tables: { select: { tableId: true, delayMinutes: true } } },
    });
    const today = sessions.filter((s) => formatDateOnly(s.date) === todayInTimezone(s.event.timezone, now));
    if (today.length === 0) return out;
    const rows = await db.match.findMany({
      where: { sessionId: { in: today.map((s) => s.id) }, isVoided: false, tableId: { not: null } },
      orderBy: [{ sessionId: 'asc' }, { tableId: 'asc' }, { orderInSession: 'asc' }, { id: 'asc' }],
      select: { id: true, sessionId: true, tableId: true, status: true, resultType: true, scheduledAt: true, startedAt: true, finishedAt: true, officialAt: true, ...DURATION_SELECT },
    });
    const delays = new Map<string, number>(today.flatMap((s) => s.tables.map((t): [string, number] => [`${s.id}:${t.tableId}`, t.delayMinutes])));
    const running = new Set(today.filter((s) => isRunning(s, now)).map((s) => s.id));
    const queues = new Map<string, ForecastQueueItem[]>();
    for (const m of rows) {
      const key = `${m.sessionId}:${m.tableId}`;
      const queue = queues.get(key) ?? [];
      queue.push({ ...m, minutes: matchDurationMinutes(m) });
      queues.set(key, queue);
    }
    for (const [key, queue] of queues) {
      for (const [id, forecast] of forecastTable(queue, { now, delayMinutes: delays.get(key) ?? 0, minRestMinutes, clampToNow: running.has(sessionIdOf(key)) })) out.set(id, forecast);
    }
    return out;
  }
}
