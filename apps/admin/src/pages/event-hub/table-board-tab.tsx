import { Button, Empty, Flex, Grid, Result, Skeleton, Typography, theme } from 'antd';
import { clockInZone } from '../results/match-when-text';
import type { HubTabContext } from './hub-tab-context';
import { todayInZone, type SessionRecord } from './schedule-types';
import { SessionToolbar } from './session-toolbar';
import { TableBoardCard } from './table-board-card';
import { tableLanes } from './table-board-model';
import { TruncatedNotice } from './truncated-notice';
import { useScheduleDaySession } from './use-schedule-day-session';
import { useSessionGridMatches } from './use-session-grid-matches';

function BoardGrid({ eventId, timeZone, session }: { eventId: string; timeZone: string; session: SessionRecord }) {
  const { token } = theme.useToken();
  const screens = Grid.useBreakpoint();
  const isToday = session.date === todayInZone(timeZone);
  const matches = useSessionGridMatches(eventId, session.id, isToday);
  if (matches.isLoading) return <Skeleton active />;
  // A failed refresh keeps the board it already has; only a board that never loaded shows the error.
  if (!matches.data) return <Result status="error" title="Không tải được bảng bàn" extra={<Button onClick={() => matches.refetch()}>Thử lại</Button>} />;
  if (session.tables.length === 0) return <Empty description="Buổi này chưa có bàn" />;
  if (matches.data.data.length === 0) return <Empty description="Buổi này chưa có trận" />;

  const columns = screens.xl ? 3 : screens.md ? 2 : 1;
  // Reading dataUpdatedAt re-renders every poll, so "Chậm ~N phút" advances even when the polled rows are unchanged.
  const lanes = tableLanes(session, matches.data.data, new Date(matches.dataUpdatedAt), isToday);
  return (
    <Flex vertical gap="middle">
      {matches.data.truncated && <TruncatedNotice action="hiện" shown={matches.data.data.length} total={matches.data.total} />}
      <div style={{ display: 'grid', gap: token.margin, alignItems: 'start', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {lanes.map((lane) => <TableBoardCard key={lane.tableId} lane={lane} timeZone={timeZone} />)}
      </div>
    </Flex>
  );
}

/** Day and session pills plus "Cập nhật HH:mm:ss" from the board's own query. */
function BoardHeader({ event, canUpdate, pick, session }: { event: HubTabContext['event']; canUpdate: boolean; pick: ReturnType<typeof useScheduleDaySession>; session: SessionRecord }) {
  const matches = useSessionGridMatches(event.id, session.id, session.date === todayInZone(event.timezone));
  return (
    <Flex gap="middle" align="center" wrap>
      <SessionToolbar readOnly eventId={event.id} days={pick.days} day={pick.day} sessionsOfDay={pick.ofDay} session={session} canUpdate={canUpdate} onPick={pick.select} />
      {matches.dataUpdatedAt > 0 && <Typography.Text type="secondary">Cập nhật {clockInZone(matches.dataUpdatedAt, event.timezone)}</Typography.Text>}
    </Flex>
  );
}

/** "Bàn" tab: one card per table of the chosen session, refreshed with the grid's 15 s poll while the session is today's. */
export function TableBoardTab({ event, canUpdate }: HubTabContext) {
  const pick = useScheduleDaySession(event, { byTime: true });
  const { sessions, session } = pick;
  if (sessions.isLoading) return <Skeleton active />;
  if (sessions.isError || !sessions.data) {
    return <Result status="error" title="Không tải được danh sách buổi thi đấu" extra={<Button onClick={() => sessions.refetch()}>Thử lại</Button>} />;
  }
  if (!session) return <Empty description="Chưa có buổi thi đấu" />;
  return (
    <Flex vertical gap="middle">
      <BoardHeader event={event} canUpdate={canUpdate} pick={pick} session={session} />
      <BoardGrid eventId={event.id} timeZone={event.timezone} session={session} />
    </Flex>
  );
}
