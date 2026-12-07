import { describe, expect, it } from 'vitest';
import { forecastTable, type ForecastQueueItem } from './schedule-forecast.js';

const t = (hhmm: string) => new Date(`2026-12-07T${hhmm}:00.000Z`);
const hhmm = (iso: string | undefined) => iso?.slice(11, 16);
const base: Omit<ForecastQueueItem, 'id'> = { status: 'SCHEDULED', resultType: null, minutes: 30, scheduledAt: null, startedAt: null, finishedAt: null, officialAt: null };
const m = (id: string, over: Partial<ForecastQueueItem>): ForecastQueueItem => ({ ...base, id, ...over });
const opts = (now: string, delayMinutes = 0) => ({ now: t(now), delayMinutes, minRestMinutes: 20 });

describe('forecastTable', () => {
  it('on time: every match keeps its published time', () => {
    const out = forecastTable([m('a', { scheduledAt: t('08:00') }), m('b', { scheduledAt: t('08:30') })], opts('07:00'));
    expect(hhmm(out.get('a')?.at)).toBe('08:00');
    expect(hhmm(out.get('b')?.at)).toBe('08:30');
    expect(out.get('a')?.early).toBe(false);
  });

  it('a LIVE match running over pushes the next one to now, and the chain after it', () => {
    const queue = [m('a', { status: 'LIVE', scheduledAt: t('08:00'), startedAt: t('08:00') }), m('b', { scheduledAt: t('08:30') }), m('c', { scheduledAt: t('09:00') })];
    const out = forecastTable(queue, opts('08:50'));
    expect(hhmm(out.get('b')?.at)).toBe('08:50');
    expect(hhmm(out.get('c')?.at)).toBe('09:20');
  });

  it('a LIVE match inside its estimate pushes the next one to its expected end', () => {
    const queue = [m('a', { status: 'LIVE', scheduledAt: t('08:00'), startedAt: t('08:20') }), m('b', { scheduledAt: t('08:30') })];
    expect(hhmm(forecastTable(queue, opts('08:40')).get('b')?.at)).toBe('08:50');
  });

  it('a previous match that finished early (finishedAt) makes the next one early at end + rest', () => {
    const queue = [m('a', { status: 'OFFICIAL', scheduledAt: t('08:00'), startedAt: t('08:00'), finishedAt: t('08:10'), officialAt: t('08:15') }), m('b', { scheduledAt: t('08:30') })];
    const out = forecastTable(queue, opts('08:12'));
    expect(hhmm(out.get('b')?.at)).toBe('08:30');
    expect(out.get('b')?.early).toBe(false);
    const later = forecastTable([queue[0]!, m('b', { scheduledAt: t('09:00') })], opts('08:12'));
    expect(hhmm(later.get('b')?.at)).toBe('08:30');
    expect(later.get('b')?.early).toBe(true);
  });

  it('falls back to officialAt when finishedAt is missing', () => {
    const queue = [m('a', { status: 'OFFICIAL', scheduledAt: t('08:00'), startedAt: t('08:00'), officialAt: t('08:05') }), m('b', { scheduledAt: t('09:00') })];
    const out = forecastTable(queue, opts('08:06'));
    expect(hhmm(out.get('b')?.at)).toBe('08:25');
    expect(out.get('b')?.early).toBe(true);
  });

  it('an early forecast is never in the past', () => {
    const queue = [m('a', { status: 'OFFICIAL', scheduledAt: t('08:00'), finishedAt: t('08:10'), officialAt: t('08:10') }), m('b', { scheduledAt: t('11:00') })];
    expect(hhmm(forecastTable(queue, opts('09:00')).get('b')?.at)).toBe('09:00');
  });

  it('a LIVE match with "Kết thúc trận" pressed frees the table like a finished one', () => {
    const queue = [m('a', { status: 'LIVE', scheduledAt: t('08:00'), startedAt: t('08:00'), finishedAt: t('08:10') }), m('b', { scheduledAt: t('09:00') })];
    const out = forecastTable(queue, opts('08:11'));
    expect(hhmm(out.get('b')?.at)).toBe('08:30');
    expect(out.get('b')?.early).toBe(true);
  });

  it('no early pull while another match of the table is LIVE', () => {
    const queue = [
      m('a', { status: 'OFFICIAL', scheduledAt: t('08:00'), finishedAt: t('08:05'), officialAt: t('08:05') }),
      m('x', { status: 'LIVE', scheduledAt: t('08:30'), startedAt: t('08:05') }),
      m('b', { scheduledAt: t('10:00') }),
    ];
    const out = forecastTable(queue, opts('08:06'));
    expect(hhmm(out.get('b')?.at)).toBe('10:00');
    expect(out.get('b')?.early).toBe(false);
  });

  it('a table delay of +15 shifts every scheduled match', () => {
    const out = forecastTable([m('a', { scheduledAt: t('08:00') }), m('b', { scheduledAt: t('08:30') })], opts('07:00', 15));
    expect(hhmm(out.get('a')?.at)).toBe('08:15');
    expect(hhmm(out.get('b')?.at)).toBe('08:45');
  });

  it('a walkover takes no time and does not look like an early finish', () => {
    const queue = [
      m('w', { status: 'OFFICIAL', resultType: 'WALKOVER', scheduledAt: t('08:00'), officialAt: t('06:00') }),
      m('a', { scheduledAt: t('08:00') }),
      m('z', { resultType: 'WALKOVER', scheduledAt: t('08:30') }),
      m('b', { scheduledAt: t('08:30') }),
    ];
    const out = forecastTable(queue, opts('07:00'));
    expect(hhmm(out.get('a')?.at)).toBe('08:00');
    expect(out.get('a')?.early).toBe(false);
    expect(hhmm(out.get('b')?.at)).toBe('08:30');
  });

  it('after the first early match the chain never goes earlier than scheduledAt + delay', () => {
    const queue = [
      m('a', { status: 'OFFICIAL', scheduledAt: t('08:00'), finishedAt: t('08:05'), officialAt: t('08:05') }),
      m('b', { scheduledAt: t('09:00') }),
      m('c', { scheduledAt: t('09:30') }),
    ];
    const out = forecastTable(queue, opts('08:06'));
    expect(hhmm(out.get('b')?.at)).toBe('08:25');
    expect(out.get('c')?.early).toBe(false);
    expect(hhmm(out.get('c')?.at)).toBe('09:30');
  });

  it('skips a match without a published time', () => {
    expect(forecastTable([m('a', {})], opts('07:00')).size).toBe(0);
  });
});

describe('forecastTable: late and out-of-order tables', () => {
  it('a match not started by its time cannot start in the past, and pushes the chain behind it', () => {
    const queue = [
      m('a', { status: 'OFFICIAL', scheduledAt: t('08:30'), startedAt: t('08:30'), finishedAt: t('09:00'), officialAt: t('09:00') }),
      m('b', { scheduledAt: t('09:00') }),
      m('c', { scheduledAt: t('09:30') }),
    ];
    const out = forecastTable(queue, opts('09:40'));
    expect(hhmm(out.get('b')?.at)).toBe('09:40');
    expect(hhmm(out.get('c')?.at)).toBe('10:10');
    expect(out.get('b')?.early).toBe(false);
  });

  it('clampToNow false (session already ended): a not-started match keeps its published time', () => {
    const queue = [m('b', { scheduledAt: t('09:00') }), m('c', { scheduledAt: t('09:30') })];
    const ended = forecastTable(queue, { ...opts('13:00'), clampToNow: false });
    expect(hhmm(ended.get('b')?.at)).toBe('09:00');
    expect(hhmm(ended.get('c')?.at)).toBe('09:30');
    const running = forecastTable(queue, { ...opts('09:40'), clampToNow: true });
    expect(hhmm(running.get('b')?.at)).toBe('09:40');
    expect(hhmm(running.get('c')?.at)).toBe('10:10');
  });

  it('a match started out of order: the skipped match waits for it, the later ones queue after that', () => {
    const queue = [
      m('a', { status: 'OFFICIAL', scheduledAt: t('08:30'), startedAt: t('08:30'), finishedAt: t('09:00'), officialAt: t('09:00') }),
      m('b', { scheduledAt: t('09:00') }),
      m('c', { status: 'LIVE', scheduledAt: t('09:30'), startedAt: t('09:25'), minutes: 40 }),
      m('d', { scheduledAt: t('10:00') }),
    ];
    const out = forecastTable(queue, opts('09:30'));
    expect(hhmm(out.get('b')?.at)).toBe('10:05');
    expect(hhmm(out.get('d')?.at)).toBe('10:35');
    expect(out.get('b')?.early).toBe(false);
  });
});
