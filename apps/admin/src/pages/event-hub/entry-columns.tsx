import { getDefaultSortOrder } from '@refinedev/antd';
import type { CrudSorting } from '@refinedev/core';
import { Button, Flex, Space, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link } from 'react-router';
import { ConfirmActionButton } from '../../components/confirm-action-button';
import { ENTRY_STAGE_LABELS, ENTRY_STATUS_LABELS, isTeam, QUOTA_LABELS, teamRosterLine, type EntryRecord, type EntrySubEvent } from './entry-labels';
import { EntrySeedCell } from './entry-seed-cell';
import { EntryUnitCell, entryUnitText } from './entry-unit-cell';
import { ENTRY_NAME_TITLES } from './sub-event-labels';

interface EntryColumnsOptions {
  subEvent: EntrySubEvent;
  canUpdate: boolean;
  sorters: CrudSorting;
  registerSeedInput: (entryId: string, element: HTMLInputElement | null) => void;
  moveSeedFocus: (entry: EntryRecord, backwards: boolean) => boolean;
  setStatus: (entry: EntryRecord, status: EntryRecord['status']) => Promise<void>;
  /** Refreshes the table after an entry unit is saved. */
  onUnitSaved: () => unknown;
  /** Opens the roster dialog of a team entry. */
  onRoster: (entry: EntryRecord) => void;
  onError: (error: unknown) => void;
}

const dim = (entry: EntryRecord) => (entry.status === 'WITHDRAWN' ? { color: 'inherit' } : undefined);

const playersCell = (entry: EntryRecord) => (
  <Flex vertical>
    {entry.competitor.players.map((player) => (
      <span key={player.id}>
        <Link to={`/players/${player.id}/edit`} style={dim(entry)}>
          {player.fullName}
        </Link>{' '}
        <Typography.Text type="secondary">{[player.code, player.birthYear].filter(Boolean).join(' · ')}</Typography.Text>
      </span>
    ))}
  </Flex>
);

/** Team row: the team name, then its roster size and captain on one secondary line. */
const teamCell = (entry: EntryRecord) => (
  <Flex vertical>
    <span>{entry.competitor.displayName}</span>
    {entry.team && <Typography.Text type="secondary">{teamRosterLine(entry.team)}</Typography.Text>}
  </Flex>
);

export function entryColumns({ subEvent, canUpdate, sorters, registerSeedInput, moveSeedFocus, setStatus, onUnitSaved, onRoster, onError }: EntryColumnsOptions): ColumnsType<EntryRecord> {
  const team = isTeam(subEvent);
  const columns: ColumnsType<EntryRecord> = [
    {
      key: 'seed',
      dataIndex: 'seed',
      title: 'Hạt giống',
      sorter: true,
      defaultSortOrder: getDefaultSortOrder('seed', sorters),
      render: (seed: number | null, entry) =>
        canUpdate && entry.status === 'CONFIRMED' ? (
          <EntrySeedCell entry={entry} register={(element) => registerSeedInput(entry.id, element)} onTab={(backwards) => moveSeedFocus(entry, backwards)} />
        ) : (
          (seed ?? '—')
        ),
    },
    {
      key: 'displayName',
      dataIndex: ['competitor', 'displayName'],
      title: ENTRY_NAME_TITLES[subEvent.discipline.competitorKind],
      sorter: true,
      defaultSortOrder: getDefaultSortOrder('displayName', sorters),
      render: (_, entry) => (team ? teamCell(entry) : playersCell(entry)),
    },
    {
      key: 'club',
      title: 'CLB',
      render: (_, entry) =>
        team ? (
          (entry.team?.club ?? '—')
        ) : (
          <Flex vertical>
            {entry.competitor.players.map((player) => (
              <span key={player.id}>{player.club ?? '—'}</span>
            ))}
          </Flex>
        ),
    },
    {
      key: 'unit',
      title: 'Đơn vị',
      render: (_, entry) => (canUpdate && entry.status === 'CONFIRMED' ? <EntryUnitCell entry={entry} onSaved={onUnitSaved} /> : entryUnitText(entry)),
    },
  ];
  // Team sub-events take no ranking points.
  if (!team) columns.push({ key: 'points', dataIndex: 'pointsAtEntry', title: 'Điểm xếp hạng', align: 'right', render: (points: number | null) => points ?? '—' });

  if (subEvent.hasQualifying) {
    columns.push({
      key: 'stage',
      dataIndex: 'stage',
      title: 'Vòng',
      render: (stage: EntryRecord['stage']) => <Tag color={stage === 'QUALIFYING' ? 'purple' : undefined}>{ENTRY_STAGE_LABELS[stage]}</Tag>,
    });
  }

  columns.push(
    {
      key: 'status',
      dataIndex: 'status',
      title: 'Trạng thái',
      render: (status: EntryRecord['status'], entry) => (
        <Space size="small" wrap>
          <Tag color={status === 'CONFIRMED' ? 'green' : undefined}>{ENTRY_STATUS_LABELS[status]}</Tag>
          {entry.quotaType !== 'DIRECT' && <Tag color="blue">{QUOTA_LABELS[entry.quotaType]}</Tag>}
          {entry.eligibilityOverrideReason && (
            <Tooltip title={`Lý do ghi đè: ${entry.eligibilityOverrideReason}`}>
              <Tag color="orange">Ghi đè</Tag>
            </Tooltip>
          )}
        </Space>
      ),
    },
    { key: 'notes', dataIndex: 'notes', title: 'Ghi chú', render: (notes: string | null) => notes ?? '—' },
  );

  // Team rows always get "Thành viên" (read-only roles open the roster as a list); the status actions need canUpdate.
  if (canUpdate || team) {
    columns.push({
      key: 'actions',
      title: 'Thao tác',
      render: (_, entry) => {
        const roster = (
          <Button size="small" onClick={() => onRoster(entry)} aria-label={`Thành viên: ${entry.competitor.displayName}`}>
            Thành viên
          </Button>
        );
        if (!canUpdate) return roster;
        const statusAction =
          entry.status === 'CONFIRMED' ? (
            <ConfirmActionButton
              label="Rút"
              title={`Rút ${entry.competitor.displayName}?`}
              content="Đăng ký vẫn nằm trong danh sách (hiện mờ) và khôi phục được."
              okText="Rút"
              danger
              buttonProps={{ size: 'small' }}
              onConfirm={() => setStatus(entry, 'WITHDRAWN')}
            />
          ) : (
            <Button size="small" onClick={() => void setStatus(entry, 'CONFIRMED').catch(onError)}>
              Khôi phục
            </Button>
          );
        if (!team) return statusAction;
        return (
          <Space size="small">
            {roster}
            {statusAction}
          </Space>
        );
      },
    });
  }
  return columns;
}
