import { z } from 'zod';

/** Expected start of a scheduled match. `scheduledAt` (the published time) never changes; this is derived on read. */
export interface MatchForecast {
  /** ISO instant. */
  at: string;
  /** The previous match really finished early, so this one may start before its published time. */
  early: boolean;
}

/** A forecast is shown when the match may start early or the expected start differs from the published time by at least this. */
export const FORECAST_SHOW_MIN_DIFF_MINUTES = 5;

export const MATCH_DURATION_MIN_MINUTES = 1;
export const MATCH_DURATION_MAX_MINUTES = 600;
export const TABLE_DELAY_MAX_MINUTES = 240;

/** Whether the screens should print the forecast next to the published time. */
export function isForecastWorthShowing(forecast: MatchForecast | undefined | null, scheduledAt: string | null): forecast is MatchForecast {
  if (!forecast) return false;
  if (forecast.early || !scheduledAt) return true;
  return Math.abs(Date.parse(forecast.at) - Date.parse(scheduledAt)) >= FORECAST_SHOW_MIN_DIFF_MINUTES * 60_000;
}

export const setMatchDurationBody = z.object({
  expectedScheduleVersion: z.number().int().min(0),
  /** Null clears the override (the format's estimate applies again). */
  minutes: z
    .number()
    .int('Nhập số phút nguyên')
    .min(MATCH_DURATION_MIN_MINUTES, `Tối thiểu ${MATCH_DURATION_MIN_MINUTES} phút`)
    .max(MATCH_DURATION_MAX_MINUTES, `Tối đa ${MATCH_DURATION_MAX_MINUTES} phút`)
    .nullable(),
});
export type SetMatchDurationBody = z.infer<typeof setMatchDurationBody>;

export const setTableDelayBody = z.object({
  delayMinutes: z.number().int('Nhập số phút nguyên').min(0, 'Không được âm').max(TABLE_DELAY_MAX_MINUTES, `Tối đa ${TABLE_DELAY_MAX_MINUTES} phút`),
});
export type SetTableDelayBody = z.infer<typeof setTableDelayBody>;

export type SessionPresetKey = 'MORNING' | 'AFTERNOON' | 'EVENING';

/** One quick-create session preset: names and the start time from the event settings. */
export interface SessionPresetView {
  key: SessionPresetKey;
  name: string;
  nameEn: string;
  /** HH:mm */
  startTime: string;
  /** Suffix of the generated session code (D1503-SANG). */
  codeSuffix: string;
}
