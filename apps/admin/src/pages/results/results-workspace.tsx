import { matchScopeOf } from '@kamito/shared';
import { App, Flex, Table } from 'antd';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { TruncatedNotice } from '../event-hub/truncated-notice';
import { nextOnTable } from './match-slot-order';
import { matchNavigation, type NavTarget } from './match-navigation';
import { MatchScoreDrawer } from './match-score-drawer';
import { STATUS_FILTER_OPTIONS, firstOpenMatch, type MatchListItem } from './match-types';
import { useMyRole } from './match-viewer-scope';
import { ResultsFilters } from './results-filters';
import { resultsColumns } from './results-match-columns';
import type { PickerEvent } from './use-results-event';
import { useResultsList } from './use-results-list';

const MATCH_PARAM = 'match';


/** Match list plus the score drawer for one event; the `?match=` param deep-links straight into a match. */
export function ResultsWorkspace({ event }: { event: PickerEvent }) {
  const list = useResultsList(event);
  const { rows, matches, page, pageSize, schedule, wholeList, nextId } = list;
  const { message } = App.useApp();
  const [params, setParams] = useSearchParams();
  const [openId, setOpenState] = useState<string | null>(() => params.get(MATCH_PARAM));
  const total = matches.data?.total ?? 0;
  const role = useMyRole();
  // An umpire's list holds only the matches assigned to them; "nothing assigned" holds only for the plain default list.
  const unfiltered = list.status === STATUS_FILTER_OPTIONS[0]?.value && !list.search.trim() && !list.subEventId && !schedule.sessionId && !schedule.tableId;
  const emptyText = role && matchScopeOf(role) === 'assigned' ? (unfiltered ? 'Chưa có trận nào được phân cho bạn' : 'Không có trận nào cần bạn nhập') : 'Không có trận nào';

  const setOpenId = (id: string | null) => {
    setOpenState(id);
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (id) next.set(MATCH_PARAM, id);
        else next.delete(MATCH_PARAM);
        return next;
      },
      { replace: true },
    );
  };

  const navigation = useMemo(
    () => matchNavigation((rows ?? []).map((row) => row.id), openId, page, pageSize, total, wholeList),
    [rows, openId, page, pageSize, total, wholeList],
  );

  // A whole list is paged on the client only: opening a row elsewhere takes the table to the page that holds it.
  const openRow = (id: string, ids: readonly string[] | undefined = rows?.map((row) => row.id)) => {
    const index = wholeList ? (ids?.indexOf(id) ?? -1) : -1;
    if (index >= 0) list.setPage(Math.floor(index / pageSize) + 1);
    setOpenId(id);
  };

  const goTo = async (target: NavTarget | null) => {
    if (!target) return;
    if (target.kind === 'row') return openRow(target.id);
    try {
      const result = await list.fetchPage(target.page);
      const pick = target.pick === 'first' ? result.data[0] : result.data.at(-1);
      list.setPage(target.page);
      setOpenId(pick?.id ?? null);
    } catch {
      void message.error('Không tải được trang kế tiếp, thử lại sau');
    }
  };

  // Players stay at the table they just played on, so its next match comes first; the server's list order is the fallback.
  const openNext = async (finishedTableId: string | null) => {
    const fresh = await matches.refetch();
    let sameTable: MatchListItem | undefined;
    if (finishedTableId) {
      sameTable = await nextOnTable({ eventId: event.id, tableId: finishedTableId, sessionId: schedule.sessionId, pageSize }).catch(() => undefined);
    }
    const freshRows = fresh.data?.data;
    const fallback = wholeList ? firstOpenMatch(freshRows) : await list.fetchPage(1).then((result) => firstOpenMatch(result.data), () => undefined);
    const pick = sameTable ?? fallback;
    if (pick) openRow(pick.id, freshRows?.map((row) => row.id));
    else setOpenId(null);
  };

  const onForeignMatch = () => {
    void message.warning('Trận này không thuộc giải đang chọn');
    setOpenId(null);
  };

  return (
    <Flex vertical gap="middle">
      <ResultsFilters list={list} />
      {matches.data?.truncated && <TruncatedNotice action="hiện" shown={rows?.length ?? 0} total={total} />}
      <Table<MatchListItem>
        rowKey="id"
        scroll={{ x: true }}
        size="middle"
        loading={matches.isLoading || matches.isPlaceholderData}
        dataSource={rows}
        locale={{ emptyText: matches.isError ? 'Không tải được danh sách trận' : emptyText }}
        rowClassName={(row) => (row.id === nextId ? 'ant-table-row-selected' : '')}
        pagination={{ current: page, pageSize, total: wholeList ? rows?.length : total, showSizeChanger: false, onChange: list.setPage }}
        onRow={(row) => ({
          onClick: () => setOpenId(row.id),
          onKeyDown: (keyEvent) => keyEvent.key === 'Enter' && setOpenId(row.id),
          tabIndex: 0,
          style: { cursor: 'pointer' },
        })}
        columns={resultsColumns(event.timezone, nextId, setOpenId)}
      />
      <MatchScoreDrawer
        matchId={openId}
        eventId={event.id}
        timeZone={event.timezone}
        liveScoringMode={event.liveScoringMode}
        navigation={navigation && { ...navigation, scope: list.status === 'OPEN' ? 'chờ kết quả' : 'trong danh sách' }}
        onNavigate={(direction) => void goTo(direction === 'prev' ? navigation?.prev ?? null : navigation?.next ?? null)}
        onClose={() => setOpenId(null)}
        onForeignMatch={onForeignMatch}
        onStarted={() => void matches.refetch()}
        onConfirmed={(tableId) => void openNext(tableId)}
        onReload={() => void matches.refetch()}
      />
    </Flex>
  );
}
