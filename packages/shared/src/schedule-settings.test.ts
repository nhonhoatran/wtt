import { describe, expect, it } from 'vitest';
import { findAppSetting } from './app-setting-registry.js';
import { FORECAST_SHOW_MIN_DIFF_MINUTES, isForecastWorthShowing, setMatchDurationBody, setTableDelayBody } from './schedule-forecast-contract.js';
import { scheduleSettings } from './schedule-settings.js';

describe('schedule settings', () => {
  it('the live forecast switch is registered, boolean and off by default', () => {
    const def = findAppSetting('schedule.liveForecast');
    expect(def).toBe(scheduleSettings.scheduleLiveForecast);
    expect(def?.defaultValue).toBe(false);
    expect(def?.editor).toEqual({ kind: 'boolean' });
  });

  it('session presets default to 07:30, 13:30, 18:00 and accept only HH:mm', () => {
    const keys = ['schedule.sessionPreset.morning', 'schedule.sessionPreset.afternoon', 'schedule.sessionPreset.evening'];
    expect(keys.map((k) => findAppSetting(k)?.defaultValue)).toEqual(['07:30', '13:30', '18:00']);
    const schema = findAppSetting(keys[0]!)!.schema;
    for (const ok of ['00:00', '07:30', '23:59']) expect(schema.safeParse(ok).success).toBe(true);
    for (const bad of ['24:00', '7:30', '07:60', '0730', '']) expect(schema.safeParse(bad).success).toBe(false);
  });
});

describe('forecast contract', () => {
  it('shows a forecast (late or early) only when 5+ minutes away from the published time', () => {
    const at = (minutes: number) => new Date(Date.parse('2026-12-07T08:00:00Z') + minutes * 60_000).toISOString();
    const scheduled = '2026-12-07T08:00:00.000Z';
    expect(FORECAST_SHOW_MIN_DIFF_MINUTES).toBe(5);
    expect(isForecastWorthShowing(undefined, scheduled)).toBe(false);
    expect(isForecastWorthShowing({ at: at(4), early: false }, scheduled)).toBe(false);
    expect(isForecastWorthShowing({ at: at(5), early: false }, scheduled)).toBe(true);
    expect(isForecastWorthShowing({ at: at(-3), early: true }, scheduled)).toBe(false);
    expect(isForecastWorthShowing({ at: at(-5), early: true }, scheduled)).toBe(true);
  });

  it('validates duration (1..600 or null) and delay (0..240)', () => {
    expect(setMatchDurationBody.safeParse({ expectedScheduleVersion: 0, minutes: null }).success).toBe(true);
    for (const minutes of [0, 601, 1.5]) expect(setMatchDurationBody.safeParse({ expectedScheduleVersion: 0, minutes }).success).toBe(false);
    expect(setTableDelayBody.safeParse({ delayMinutes: 240 }).success).toBe(true);
    for (const delayMinutes of [-1, 241, 2.5]) expect(setTableDelayBody.safeParse({ delayMinutes }).success).toBe(false);
  });
});
