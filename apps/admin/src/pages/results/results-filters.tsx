import { Flex, Input, Select, Typography } from 'antd';
import { sessionDatedLabel } from '../event-hub/schedule-types';
import { subEventTitle } from '../event-hub/sub-event-labels';
import { STATUS_FILTER_OPTIONS } from './match-types';
import type { ResultsList } from './use-results-list';

const SUB_EVENT_SELECT_MIN_WIDTH = 200;
const SESSION_SELECT_MIN_WIDTH = 220;
const TABLE_SELECT_MIN_WIDTH = 140;
const STATUS_SELECT_WIDTH = 150;
const SEARCH_WIDTH = 260;

/** Wall-clock time with seconds in the event's timezone, like the "Giờ" column. */
const clockInZone = (timestamp: number, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(timestamp);

export function ResultsFilters({ list }: { list: ResultsList }) {
  const { schedule } = list;
  return (
    <Flex wrap align="center" gap="small">
      <Select
        aria-label="Nội dung"
        allowClear
        placeholder="Tất cả nội dung"
        value={list.subEventId}
        options={list.subEvents.map((row) => ({ value: row.id, label: subEventTitle(row) }))}
        onChange={list.onSubEvent}
        style={{ minWidth: SUB_EVENT_SELECT_MIN_WIDTH }}
      />
      <Select
        aria-label="Buổi thi đấu"
        allowClear
        placeholder="Tất cả buổi"
        value={schedule.sessionId}
        options={schedule.sessions.map((row) => ({ value: row.id, label: sessionDatedLabel(row) }))}
        onChange={list.onSession}
        style={{ minWidth: SESSION_SELECT_MIN_WIDTH }}
      />
      <Select aria-label="Bàn" allowClear placeholder="Tất cả bàn" value={schedule.tableId} options={schedule.tables} onChange={list.onTable} style={{ minWidth: TABLE_SELECT_MIN_WIDTH }} />
      <Select aria-label="Trạng thái" value={list.status} options={STATUS_FILTER_OPTIONS} onChange={list.onStatus} style={{ width: STATUS_SELECT_WIDTH }} />
      <Input.Search allowClear placeholder="Tên VĐV hoặc số trận" value={list.search} onChange={(event) => list.onSearch(event.target.value)} style={{ width: SEARCH_WIDTH }} />
      {list.updatedAt > 0 && <Typography.Text type="secondary">Cập nhật {clockInZone(list.updatedAt, list.timeZone)}</Typography.Text>}
    </Flex>
  );
}
