import { Flex, Grid, Input, Select, Typography } from 'antd';
import { sessionDatedLabel } from '../event-hub/schedule-types';
import { tableDisplayName } from '../event-hub/table-display-name';
import { subEventTitle } from '../event-hub/sub-event-labels';
import { STATUS_FILTER_OPTIONS } from './match-types';
import { clockInZone } from './match-when-text';
import { ResultsFiltersPhone } from './results-filters-phone';
import { useOfficialOptions } from './use-official-options';
import type { ResultsList } from './use-results-list';

const SUB_EVENT_SELECT_MIN_WIDTH = 200;
const SESSION_SELECT_MIN_WIDTH = 220;
const TABLE_SELECT_MIN_WIDTH = 140;
const UMPIRE_SELECT_MIN_WIDTH = 160;
const STATUS_SELECT_WIDTH = 150;
const SEARCH_WIDTH = 260;

export function ResultsFilters({ list }: { list: ResultsList }) {
  const { schedule } = list;
  const officials = useOfficialOptions();
  const phone = !Grid.useBreakpoint().sm;
  // On a phone the selects fill the bottom sheet; on a wide screen they keep their own widths in one row.
  const full = phone ? { width: '100%' } : undefined;
  const selects = (
    <>
      <Select
        aria-label="Nội dung"
        allowClear
        placeholder="Tất cả nội dung"
        value={list.subEventId}
        options={list.subEvents.map((row) => ({ value: row.id, label: subEventTitle(row) }))}
        onChange={list.onSubEvent}
        style={full ?? { minWidth: SUB_EVENT_SELECT_MIN_WIDTH }}
      />
      <Select
        aria-label="Buổi thi đấu"
        allowClear
        placeholder="Tất cả buổi"
        value={schedule.sessionId}
        options={schedule.sessions.map((row) => ({ value: row.id, label: sessionDatedLabel(row) }))}
        onChange={list.onSession}
        style={full ?? { minWidth: SESSION_SELECT_MIN_WIDTH }}
      />
      <Select aria-label="Bàn" allowClear placeholder="Tất cả bàn" value={schedule.tableId} options={schedule.tables} onChange={list.onTable} style={full ?? { minWidth: TABLE_SELECT_MIN_WIDTH }} />
      {officials.canList && (
        <Select
          aria-label="Trọng tài"
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="Tất cả trọng tài"
          value={list.umpireId}
          options={officials.options}
          loading={officials.isLoading}
          onChange={(value: string | undefined) => list.onUmpire(value)}
          style={full ?? { minWidth: UMPIRE_SELECT_MIN_WIDTH }}
        />
      )}
      <Select aria-label="Trạng thái" value={list.status} options={STATUS_FILTER_OPTIONS} onChange={list.onStatus} style={full ?? { width: STATUS_SELECT_WIDTH }} />
    </>
  );
  const search = <Input.Search allowClear placeholder="Tên VĐV hoặc số trận" value={list.search} onChange={(event) => list.onSearch(event.target.value)} style={phone ? undefined : { width: SEARCH_WIDTH }} />;
  const updated = list.updatedAt > 0 && <Typography.Text type="secondary">Cập nhật {clockInZone(list.updatedAt, list.timeZone)}</Typography.Text>;
  if (phone) {
    const table = schedule.sessions.flatMap((row) => row.tables).find((row) => row.tableId === schedule.tableId);
    const active = (list.subEventId ? 1 : 0) + (list.umpireId ? 1 : 0) + (list.status === STATUS_FILTER_OPTIONS[0]?.value ? 0 : 1);
    const label = table ? (tableDisplayName(table) ?? 'Bộ lọc') : 'Bộ lọc';
    return (
      <Flex vertical gap="small">
        <Flex gap="small">
          {search}
          <ResultsFiltersPhone label={active > 0 ? `${label} (${active})` : label}>{selects}</ResultsFiltersPhone>
        </Flex>
        {updated}
      </Flex>
    );
  }
  return (
    <Flex wrap align="center" gap="small">
      {selects}
      {search}
      {updated}
    </Flex>
  );
}
