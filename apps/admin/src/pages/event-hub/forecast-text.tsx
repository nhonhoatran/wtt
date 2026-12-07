import { Tag, Typography } from 'antd';
import { isForecastWorthShowing } from '@kamito/shared';
import { timeInZone, type ScheduleMatch } from './schedule-types';

/** "Dự kiến HH:mm" (+ "Có thể vào sớm") for a SCHEDULED match whose forecast differs from its published time; nothing otherwise, so the setting off leaves the card as today. */
export function ForecastText({ match, timeZone }: { match: Pick<ScheduleMatch, 'forecast' | 'scheduledAt' | 'status'>; timeZone: string }) {
  const { forecast } = match;
  if (match.status !== 'SCHEDULED' || !isForecastWorthShowing(forecast, match.scheduledAt)) return null;
  return (
    <Typography.Text type="secondary">
      Dự kiến {timeInZone(forecast.at, timeZone)}
      {forecast.early && <Tag color="green" style={{ marginInlineStart: 8 }}>Có thể vào sớm</Tag>}
    </Typography.Text>
  );
}
