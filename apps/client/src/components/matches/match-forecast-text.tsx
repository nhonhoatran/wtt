import { isForecastWorthShowing, type MatchForecast } from '@kamito/shared';
import { format, type Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { formatClock } from '../../lib/format-date-time';
import styles from './match-forecast-text.module.css';

interface Props {
  forecast: MatchForecast | undefined;
  scheduledAt: string | null;
  locale: Locale;
  timeZone: string;
  t: Dictionary;
  className?: string;
}

/**
 * "dự kiến 14:35" or "có thể vào sớm" next to a published time. Renders nothing without a forecast (setting off, other day, not scheduled)
 * or when it is within the threshold of the published time, so the setting off leaves every card as it was.
 */
export function MatchForecastText({ forecast, scheduledAt, locale, timeZone, t, className }: Props) {
  if (!isForecastWorthShowing(forecast, scheduledAt)) return null;
  const text = forecast.early ? t.match.forecast.early : format(t.match.forecast.expected, { time: formatClock(forecast.at, locale, timeZone) });
  const time = formatClock(forecast.at, locale, timeZone);
  return (
    <span className={className ? `${styles.forecast} ${className}` : styles.forecast} data-forecast={forecast.early ? 'early' : 'late'}>
      {forecast.early ? `${text} · ${time}` : text}
    </span>
  );
}
