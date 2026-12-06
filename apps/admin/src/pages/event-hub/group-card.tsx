import { Alert, App, Button, Card, Flex, Table, Tag, theme, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { apiFetch } from '../../api/http-client';
import type { CompetitorKind } from '../../resources/disciplines/discipline-labels.ts';
import { standingsColumns } from './group-standings-columns';
import { ENTRY_NAME_TITLES } from './sub-event-labels';
import { GroupMemberList, type MemberSwapControl } from './group-member-list';
import { GroupSchedule } from './group-schedule';
import type { EntryBrief, GroupRecord, GroupStanding } from './draw-types';
import { conflictTagLabel } from './same-club-groups';
import type { DrawCall } from './use-draw-call';

interface GroupCardProps {
  group: GroupRecord;
  /** Names the entry column; a team group also shows rubbers won-lost. */
  kind: CompetitorKind;
  canUpdate: boolean;
  canWithdraw: boolean;
  /** Draft preview shows the member list; a published group shows the standings table. */
  draft: boolean;
  /** Entry ids sharing a club with another member of this group. */
  flaggedIds: ReadonlySet<string>;
  swap?: MemberSwapControl;
  call: DrawCall;
  report: (error: unknown) => void;
  onChanged: () => Promise<unknown>;
  onTiebreak: (group: GroupRecord) => void;
  onWithdraw: (entry: EntryBrief) => void;
}

export function GroupCard({ group, kind, canUpdate, canWithdraw, draft, flaggedIds, swap, call, report, onChanged, onTiebreak, onWithdraw }: GroupCardProps) {
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const [recomputing, setRecomputing] = useState(false);
  const entries = new Map(group.members.map((member) => [member.entryId, member.entry]));
  const standings = [...group.standings].sort((a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER));
  const needsTiebreak = standings.some((row) => row.needsManualTiebreak);
  const lotDecided = !needsTiebreak && standings.some((row) => row.byLot);
  const flagged = flaggedIds.size > 0;
  const flagLabel = conflictTagLabel(group.members.filter((m) => flaggedIds.has(m.entryId)).map((m) => Boolean(m.entry.unit)));
  const columns: ColumnsType<GroupStanding> = [
    ...standingsColumns<GroupStanding>((row) => entries.get(row.entryId)?.displayName ?? '—', { nameTitle: ENTRY_NAME_TITLES[kind], rubbers: kind === 'TEAM' }),
    ...(canWithdraw
      ? [
          {
            title: 'Thao tác',
            render: (_: unknown, row: GroupStanding) => {
              const entry = entries.get(row.entryId);
              return entry && entry.status !== 'WITHDRAWN' ? (
                <Button size="small" danger aria-label={`Rút ${entry.displayName} khỏi bảng ${group.code}`} onClick={() => onWithdraw(entry)}>
                  Rút khỏi bảng
                </Button>
              ) : null;
            },
          },
        ]
      : []),
  ];

  const recompute = async () => {
    setRecomputing(true);
    try {
      await call(() => apiFetch(`/admin/groups/${group.id}/recompute`, { method: 'POST' }));
      message.success(`Đã tính lại BXH bảng ${group.code}`);
      await onChanged();
    } catch (error) {
      report(error);
    } finally {
      setRecomputing(false);
    }
  };

  const extra = draft ? (
    <Typography.Text type="secondary">{group.members.length} VĐV</Typography.Text>
  ) : (
    canUpdate && (
      <Button size="small" loading={recomputing} onClick={recompute}>
        Tính lại BXH
      </Button>
    )
  );

  return (
    <Card
      size="small"
      title={
        <Flex gap="small" align="center" wrap>
          {`Bảng ${group.code}`}
          {flagged && <Tag color="warning">{flagLabel}</Tag>}
        </Flex>
      }
      style={flagged ? { borderColor: token.colorWarning } : undefined}
      extra={extra}
    >
      {draft ? (
        <GroupMemberList group={group} flaggedIds={flaggedIds} swap={swap} />
      ) : (
        <Flex vertical gap="small">
          {needsTiebreak && (
            <Alert
              type="warning"
              showIcon
              message="Cần phá hòa thủ công"
              action={
                canUpdate && (
                  <Button size="small" type="primary" onClick={() => onTiebreak(group)}>
                    Phá hòa
                  </Button>
                )
              }
            />
          )}
          {lotDecided && (
            <Alert
              type="info"
              showIcon
              message="Có thứ hạng đang xếp bằng bốc thăm tự động"
              action={
                canUpdate && (
                  <Button size="small" onClick={() => onTiebreak(group)}>
                    Xếp tay
                  </Button>
                )
              }
            />
          )}
          <Table<GroupStanding> dataSource={standings} rowKey="entryId" size="small" pagination={false} scroll={{ x: 'max-content' }} columns={columns} />
          <GroupSchedule group={group} />
        </Flex>
      )}
    </Card>
  );
}
