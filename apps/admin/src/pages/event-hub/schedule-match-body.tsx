import { Flex, Typography, theme } from 'antd';
import { MATCH_STATUS_COLORS, MATCH_STATUS_LABELS, sideName } from '../results/match-types';
import { roundTitle } from './draw-labels';
import { scheduleDisciplineColor } from './schedule-discipline-colors';
import { timeInZone, type ScheduleMatch } from './schedule-types';
import { StatusTag } from '../../components/status-tag';

/** One match as the schedule screens write it: meta line, the two sides, status tag and planned time. */
export function MatchBody({ match, timeZone }: { match: ScheduleMatch; timeZone: string }) {
  const { token } = theme.useToken();
  return (
    <Flex vertical gap={token.marginXXS} style={{
      minWidth: 0, flex: 1, overflowWrap: 'anywhere',
      borderInlineStart: `${token.lineWidthBold * 2}px solid ${scheduleDisciplineColor(match.discipline?.colorHex) ?? token.colorBorderSecondary}`,
      paddingInlineStart: token.paddingXXS,
    }}>
      <Typography.Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
        #{match.matchNo} · {match.subEventCode} · {roundTitle(match.roundCode, match.roundNumber)}
        {match.groupCode ? ` · Bảng ${match.groupCode}` : ''}
      </Typography.Text>
      <Typography.Text strong>
        {sideName(match.side1)}
      </Typography.Text>
      <Typography.Text strong>
        {sideName(match.side2)}
      </Typography.Text>
      <Flex gap="small" align="center">
        {match.status !== 'SCHEDULED' && (
          <StatusTag status={match.status} labels={MATCH_STATUS_LABELS} colors={MATCH_STATUS_COLORS} style={{ marginInlineEnd: 0 }} />
        )}
        {match.scheduledAt && <Typography.Text type="secondary">{timeInZone(match.scheduledAt, timeZone)}</Typography.Text>}
      </Flex>
    </Flex>
  );
}
