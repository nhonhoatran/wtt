import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { apiFetch } from '../../api/http-client';
import { DAY_QUERY_PARAM, SESSION_QUERY_PARAM } from './entry-labels';
import type { HubTabContext } from './hub-tab-context';
import { defaultDay, sessionByTime } from './schedule-day-pick';
import { sessionsKey, todayInZone, type SessionRecord } from './schedule-types';

const hmInZone = (timeZone: string) => new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());

/**
 * The event's sessions and the day / session picked in ?day= and ?session=, shared by the schedule tab and the table board.
 * `byTime` (board): without ?session=, today's default is the session running now (else the next), not the first of the day.
 * `refetchMs` (board while live): re-reads the sessions so another device's umpire assignment shows up.
 */
export function useScheduleDaySession(event: HubTabContext['event'], { byTime = false, refetchMs = false }: { byTime?: boolean; refetchMs?: number | false } = {}) {
  const [params, setParams] = useSearchParams();
  const sessions = useQuery({
    queryKey: sessionsKey(event.id),
    queryFn: async () => (await apiFetch<{ data: SessionRecord[] }>(`/admin/events/${event.id}/sessions`)).data,
    refetchInterval: refetchMs,
  });
  const all = sessions.data ?? [];
  const days = [...new Set(all.map((item) => item.date))];
  const today = todayInZone(event.timezone);
  const picked = params.get(DAY_QUERY_PARAM) ?? '';
  const day = days.includes(picked) ? picked : defaultDay(days, event.lifecycle === 'ONGOING', today);
  const ofDay = all.filter((item) => item.date === day);
  const named = ofDay.find((item) => item.id === params.get(SESSION_QUERY_PARAM));
  const session = named ?? (byTime && day === today ? sessionByTime(ofDay, hmInZone(event.timezone)) : ofDay[0]);

  const select = (nextDay: string | undefined, sessionId?: string) =>
    setParams((current) => {
      if (nextDay) current.set(DAY_QUERY_PARAM, nextDay);
      else current.delete(DAY_QUERY_PARAM);
      if (sessionId) current.set(SESSION_QUERY_PARAM, sessionId);
      else current.delete(SESSION_QUERY_PARAM);
      return current;
    });
  return { sessions, days, day, ofDay, session, select };
}
