import type { SessionRecord } from './schedule-types';

/** Today's day when the event is on and has one, otherwise the first day. */
export function defaultDay(days: string[], ongoing: boolean, today: string): string | undefined {
  return ongoing && days.includes(today) ? today : days[0];
}

/** The session running at `nowHm` ("HH:mm", event timezone), else the next one to start, else the last of the day. */
export function sessionByTime<T extends Pick<SessionRecord, 'startTime' | 'endTime'>>(sessionsOfDay: T[], nowHm: string): T | undefined {
  const running = sessionsOfDay.filter((item) => item.startTime <= nowHm).at(-1);
  if (running && (!running.endTime || nowHm < running.endTime)) return running;
  return sessionsOfDay.find((item) => item.startTime > nowHm) ?? running ?? sessionsOfDay[0];
}
