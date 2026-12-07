import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MatchForecastText } from '../../src/components/matches/match-forecast-text';
import { getDictionary } from '../../src/i18n/get-dictionary';

const tz = 'Asia/Ho_Chi_Minh';
// 08:00 and 08:10 UTC are 15:00 and 15:10 in Ho Chi Minh time
const scheduledAt = '2026-12-07T08:00:00.000Z';
const render = (forecast: { at: string; early: boolean } | undefined, locale: 'vi' | 'en' = 'vi') =>
  renderToStaticMarkup(createElement(MatchForecastText, { forecast, scheduledAt, locale, timeZone: tz, t: getDictionary(locale) }));

describe('MatchForecastText', () => {
  it('renders nothing without a forecast (setting off) or within the 5 minute threshold', () => {
    expect(render(undefined)).toBe('');
    expect(render({ at: '2026-12-07T08:04:00.000Z', early: false })).toBe('');
  });

  it('shows the expected time in the event time zone from 5 minutes on', () => {
    expect(render({ at: '2026-12-07T08:10:00.000Z', early: false })).toContain('dự kiến 15:10');
    expect(render({ at: '2026-12-07T08:10:00.000Z', early: false }, 'en')).toContain('expected 15:10');
  });

  it('says "may start early" from 5 minutes early on, not for a smaller gain', () => {
    expect(render({ at: '2026-12-07T07:58:00.000Z', early: true })).toBe('');
    const html = render({ at: '2026-12-07T07:55:00.000Z', early: true });
    expect(html).toContain('có thể vào sớm');
    expect(html).toContain('14:55');
    expect(render({ at: '2026-12-07T07:55:00.000Z', early: true }, 'en')).toContain('may start early');
  });
});
