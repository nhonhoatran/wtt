import { Flex, Tag, Typography } from 'antd';
import { roundTitle } from '../event-hub/draw-labels';
import { matchInfoLine } from './match-when-text';
import { MATCH_STATUS_COLORS, MATCH_STATUS_LABELS, type MatchDetail } from './match-types';
import { MatchStreamField } from './match-stream-field';
import { MatchUmpireField } from './match-umpire-field';
import { StatusTag } from '../../components/status-tag';

export function MatchDrawerHeader({ detail, timeZone }: { detail: MatchDetail; timeZone: string }) {
  return (
    <Flex vertical gap={4}>
      <Flex wrap align="center" gap="small">
        <Typography.Title level={4} style={{ margin: 0 }}>{`Trận #${detail.matchNo}`}</Typography.Title>
        <StatusTag status={detail.status} labels={MATCH_STATUS_LABELS} colors={MATCH_STATUS_COLORS} />
        <Tag>{detail.subEventName ?? detail.subEventCode}</Tag>
        <Tag>{`${roundTitle(detail.roundCode, detail.roundNumber)}${detail.groupCode ? ` · Bảng ${detail.groupCode}` : ''}`}</Tag>
      </Flex>
      <Typography.Text type="secondary">{matchInfoLine(detail, timeZone)}</Typography.Text>
      <MatchUmpireField detail={detail} />
      <MatchStreamField detail={detail} />
    </Flex>
  );
}
