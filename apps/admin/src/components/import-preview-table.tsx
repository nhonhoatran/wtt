import { maskCccd } from '@kamito/shared';
import { useTable } from '@refinedev/antd';
import { useCan } from '@refinedev/core';
import { Flex, Table, Tabs, Typography, theme } from 'antd';
import { useState } from 'react';
import { useListPageSize } from '../providers/use-list-page-size';
import {
  PLAYER_ACTION_LABELS,
  ROW_STATUS_COLORS,
  ROW_STATUS_LABELS,
  ROW_STATUS_ORDER,
  type ImportJob,
  type ImportRow,
  type ImportRowPlayer,
  type ImportRowStatus,
} from '../resources/imports/import-labels';
import { importFixHint } from '../resources/imports/import-fix-hints';
import { ImportRowDecisionSelect } from './import-row-decision-select';
import { useTableScroll } from './use-table-scroll';
import { FormInstanceHost } from './form-instance-host';
import { StatusTag } from './status-tag';

const ALL_TAB = 'ALL';
/** Long validation messages wrap inside this width instead of stretching a phone-width table. */
const MESSAGES_MAX_WIDTH = 320;

interface ImportPreviewTableProps {
  job: ImportJob;
  editable: boolean;
  onDecided: () => void;
}

function firstTab(job: ImportJob): string {
  return ROW_STATUS_ORDER.find((status) => (job.countsByStatus?.[status] ?? 0) > 0) ?? ALL_TAB;
}

const statusFilter = (tab: string) => [{ field: 'status', operator: 'eq' as const, value: tab === ALL_TAB ? undefined : tab }];

/** Server-paged rows of one import job, one tab per row status; uncertain players are decided in place. */
export function ImportPreviewTable({ job, editable, onDecided }: ImportPreviewTableProps) {
  const tableScroll = useTableScroll();
  const { token } = theme.useToken();
  const pageSize = useListPageSize();
  const [tab, setTab] = useState(() => firstTab(job));
  const forPlayers = job.kind === 'PLAYERS';
  const canSeeIdentity = useCan({ resource: 'players', action: 'update' }).data?.can ?? false;
  const { tableProps, searchFormProps, setFilters, setCurrentPage, tableQuery } = useTable<ImportRow>({
    resource: `imports/${job.id}/rows`,
    syncWithLocation: false,
    pagination: { pageSize },
    filters: { initial: statusFilter(tab) },
  });

  const changeTab = (key: string) => {
    setTab(key);
    setCurrentPage(1);
    setFilters(statusFilter(key), 'replace');
  };
  const decided = () => {
    void tableQuery.refetch();
    onDecided();
  };

  const renderPlayer = (row: ImportRow, player: ImportRowPlayer) => {
    const candidates = row.candidates.find((item) => item.slot === player.slot)?.players ?? [];
    const described = forPlayers
      ? [row.data.code ?? player.code ?? (player as { playerCode?: string | null }).playerCode, row.data.fullName, row.data.birthYear].filter(Boolean).join(' · ')
      : [player.code, player.fullName, player.club, player.birthYear].filter(Boolean).join(' · ');
    return (
      <Flex key={player.slot} vertical gap={token.marginXXS}>
        <Typography.Text>{described || '—'}</Typography.Text>
        {player.action === 'NEEDS_CONFIRM' || (row.status === 'NEEDS_CONFIRM' && candidates.length > 0) ? (
          <ImportRowDecisionSelect
            importId={job.id}
            rowNo={row.rowNo}
            slot={player.slot}
            candidates={candidates}
            value={row.decisions?.[String(player.slot)]}
            disabled={!editable}
            onDecided={decided}
          />
        ) : (
          <Typography.Text type="secondary">{PLAYER_ACTION_LABELS[player.action]}</Typography.Text>
        )}
      </Flex>
    );
  };

  const tabs = [...ROW_STATUS_ORDER, ALL_TAB].map((key) => ({
    key,
    label: key === ALL_TAB ? `Tất cả (${job.totalRows ?? 0})` : `${ROW_STATUS_LABELS[key as ImportRowStatus]} (${job.countsByStatus?.[key as ImportRowStatus] ?? 0})`,
  }));

  return (
    <div>
      <Tabs size="small" activeKey={tab} onChange={changeTab} items={tabs} />
      <FormInstanceHost form={searchFormProps.form} />
      <Table<ImportRow>
        {...tableProps}
        rowKey="rowNo" scroll={tableScroll}
        size="small"
        onRow={(row) => ({ style: row.status === 'NEEDS_CONFIRM' ? { background: token.colorWarningBg } : undefined })}
      >
        <Table.Column<ImportRow> dataIndex="rowNo" title="Dòng" width={64} />
        <Table.Column<ImportRow>
          dataIndex="status"
          title="Trạng thái"
          render={(status: ImportRowStatus) => <StatusTag status={status} labels={ROW_STATUS_LABELS} colors={ROW_STATUS_COLORS} />}
        />
        {!forPlayers && <Table.Column<ImportRow> key="subEvent" title="Mã nội dung" render={(_, row) => row.data.subEventCode || '—'} />}
        <Table.Column<ImportRow>
          key="players"
          title="VĐV"
          render={(_, row) => <Flex vertical gap={token.marginXS}>{row.data.players.map((player) => renderPlayer(row, player))}</Flex>}
        />
        {forPlayers ? (
          <Table.Column<ImportRow> key="unit" title="Đơn vị" render={(_, row) => row.data.unitCode || '—'} />
        ) : (
          <Table.Column<ImportRow>
            key="extra"
            title="Vòng / suất / hạt giống"
            render={(_, row) => [row.data.stage, row.data.quotaType, row.data.seed].filter((value) => value !== null && value !== '').join(' · ') || '—'}
          />
        )}
        {forPlayers && canSeeIdentity && (
          <Table.Column<ImportRow> key="cccd" title="CCCD" render={(_, row) => (row.data.cccdLast4 ? maskCccd(row.data.cccdLast4) : '—')} />
        )}
        <Table.Column<ImportRow>
          key="messages"
          title="Ghi chú kiểm tra"
          render={(_, row) =>
            row.messages.length ? (
              <Flex vertical style={{ maxWidth: MESSAGES_MAX_WIDTH, whiteSpace: 'normal' }}>
                {row.messages.map((text) => (
                  <span key={text}>
                    <Typography.Text type={row.status === 'ERROR' ? 'danger' : 'warning'}>{text}</Typography.Text>
                    {importFixHint(text) && <Typography.Text type="secondary"> Cách sửa: {importFixHint(text)}</Typography.Text>}
                  </span>
                ))}
              </Flex>
            ) : (
              '—'
            )
          }
        />
      </Table>
    </div>
  );
}
