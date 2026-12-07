import type { Prisma } from '@kamito/db';
import { pickMatchFormat } from '../draws/round-format-view.js';
import { tieFormatOf } from '../public-competition/public-live-games.js';

const MINUTES = { select: { matchFormat: { select: { estimatedMinutes: true } } } } as const;

export const DURATION_SELECT = {
  estimatedMinutesOverride: true,
  round: MINUTES,
  draw: MINUTES,
  subEvent: { select: { teamFormat: true, matchFormat: { select: { estimatedMinutes: true } } } },
} satisfies Prisma.MatchSelect;

type DurationRow = Prisma.MatchGetPayload<{ select: typeof DURATION_SELECT }>;

/**
 * Planned minutes of one match: the desk's override when set, else the format's estimate (a team tie plans for every rubber of
 * its preset, worst case, each rubber played in that format). One function for the timeline, auto-schedule, conflicts and the forecast.
 */
export const matchDurationMinutes = (m: DurationRow): number =>
  m.estimatedMinutesOverride ?? pickMatchFormat(m.round, m.draw, m.subEvent).estimatedMinutes * (tieFormatOf(m.subEvent.teamFormat)?.rubbers.length ?? 1);
