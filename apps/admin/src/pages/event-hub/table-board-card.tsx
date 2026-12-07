import { EditOutlined, EyeOutlined, VideoCameraOutlined } from '@ant-design/icons';
import { Button, Card, Flex, Tag, Tooltip, Typography, theme } from 'antd';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { resultsLink } from '../dashboard/pending-match-status';
import type { LiveScoringMode } from '@kamito/shared';
import { MatchFinishButton } from '../results/match-finish-button';
import { MatchPointScoringLink } from '../results/match-live-point-indicator';
import { MatchStartButton } from '../results/match-start-button';
import { ForecastText } from './forecast-text';
import { MatchBody } from './schedule-match-body';
import { timeInZone, type ScheduleMatch } from './schedule-types';
import type { BoardBadge, TableLane } from './table-board-model';

function Badge({ badge }: { badge: BoardBadge }) {
  if (badge.kind === 'busy') {
    return (
      <Tooltip trigger={['hover', 'focus']} title={badge.playerName}>
        <Tag color="gold" tabIndex={0} role="note" aria-label={`${badge.playerName} đang đấu ở ${badge.tableLabel}`}>VĐV đang đấu ở {badge.tableLabel}</Tag>
      </Tooltip>
    );
  }
  if (badge.kind === 'late') return <Tag color="gold">Chậm ~{badge.minutes} phút</Tag>;
  if (badge.kind === 'delay') return <Tag color="gold">Trễ +{badge.minutes} phút</Tag>;
  return <Tag>Bàn trống</Tag>;
}

/** "Nhập" when both sides are known, "Xem" otherwise (as the results rows write it). */
function OpenLink({ match }: { match: ScheduleMatch }) {
  return (
    <Link to={resultsLink(match)}>
      {match.ready ? <Button size="small" icon={<EditOutlined />}>Nhập</Button> : <Button size="small" icon={<EyeOutlined />}>Xem</Button>}
    </Link>
  );
}

function Line({ title, match, timeZone, startable, mode }: { title: string; match: ScheduleMatch; timeZone: string; startable: boolean; mode?: LiveScoringMode }) {
  const { token } = theme.useToken();
  return (
    <Flex vertical gap={token.marginXS}>
      <Flex align="center" gap="small">
        <Typography.Text type="secondary">{title}</Typography.Text>
        {match.stream && (
          <Tooltip trigger={['hover', 'focus']} title="Có link trực tiếp">
            <VideoCameraOutlined tabIndex={0} role="img" aria-label="Có link trực tiếp" />
          </Tooltip>
        )}
      </Flex>
      <MatchBody match={match} timeZone={timeZone} />
      <ForecastText match={match} timeZone={timeZone} />
      <Flex gap="small" wrap>
        {startable && <MatchStartButton row={match} />}
        <MatchFinishButton row={match} />
        <MatchPointScoringLink mode={mode} row={match} size="small" />
        <OpenLink match={match} />
      </Flex>
    </Flex>
  );
}

const liveTitle = (match: ScheduleMatch, timeZone: string) => (match.startedAt ? `Đang đấu từ ${timeInZone(match.startedAt, timeZone)}` : 'Đang đấu');

/** One table: what is live since when, the next match (one-tap start) and the one after, with the badges HQ acts on. */
export function TableBoardCard({ lane, timeZone, liveScoringMode, onAssign, delayField }: { lane: TableLane; timeZone: string; liveScoringMode?: LiveScoringMode; onAssign?: () => void; delayField?: ReactNode }) {
  const { token } = theme.useToken();
  const { live, next, then } = lane;
  const assign = onAssign && <Button size="small" onClick={onAssign}>Phân trọng tài</Button>;
  return (
    <Card size="small" title={lane.label} extra={assign} role="region" aria-label={lane.label}>
      <Flex vertical gap={token.margin}>
        <Typography.Text type="secondary">{lane.umpireName ? `Trọng tài: ${lane.umpireName}` : 'Chưa phân trọng tài'}</Typography.Text>
        {delayField}
        {lane.badges.length > 0 && (
          <Flex gap="small" wrap>
            {lane.badges.map((badge) => <Badge key={badge.kind} badge={badge} />)}
          </Flex>
        )}
        {live.map((match) => <Line key={match.id} title={liveTitle(match, timeZone)} match={match} timeZone={timeZone} startable={false} mode={liveScoringMode} />)}
        {next && <Line title="Trận kế tiếp" match={next} timeZone={timeZone} startable mode={liveScoringMode} />}
        {then && <Line title="Sau đó" match={then} timeZone={timeZone} startable={false} />}
        {live.length === 0 && !next && <Typography.Text type="secondary">{lane.finished ? 'Không còn trận' : 'Chưa có trận'}</Typography.Text>}
      </Flex>
    </Card>
  );
}
