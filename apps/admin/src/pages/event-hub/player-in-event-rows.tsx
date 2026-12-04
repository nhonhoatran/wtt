import { Button, Empty, Flex, Tag, Typography, theme } from 'antd';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { resultsLink } from '../dashboard/pending-match-status';
import { MATCH_STATUS_COLORS, MATCH_STATUS_LABELS } from '../results/match-types';
import { ConfirmActionButton } from '../../components/confirm-action-button';
import { DRAW_KIND_LABELS, DRAW_STATUS_COLORS, DRAW_STATUS_LABELS } from './draw-labels';
import { ENTRY_STAGE_LABELS, ENTRY_STATUS_LABELS } from './entry-labels';
import type { EventPlayerOverview, PlayerEntryRow, PlayerOpenMatch, PlayerSlotRow } from './use-player-in-event';
import { timeInZone } from './schedule-types';
import { StatusTag } from '../../components/status-tag';

interface PlayerInEventRowsProps {
  overview: EventPlayerOverview;
  timeZone: string;
  /** tournaments.update: withdraw / draw actions. */
  canEditEntries: boolean;
  /** matches.update: walkover through the score drawer. */
  canScore: boolean;
  onWithdrawEntry: (entry: PlayerEntryRow) => Promise<void>;
  onSlotAction: (slot: PlayerSlotRow, entry: PlayerEntryRow) => void;
}

function Group({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  const { token } = theme.useToken();
  return (
    <Flex vertical gap={token.marginXS}>
      <Typography.Title level={5} style={{ margin: 0 }}>
        {title}
      </Typography.Title>
      {children.length > 0 ? children : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={empty} />}
    </Flex>
  );
}

function Row({ main, meta, actions }: { main: ReactNode; meta: ReactNode; actions?: ReactNode }) {
  const { token } = theme.useToken();
  return (
    <Flex justify="space-between" align="center" gap={token.margin} wrap>
      <Flex vertical>
        <span>{main}</span>
        <Typography.Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
          {meta}
        </Typography.Text>
      </Flex>
      {actions}
    </Flex>
  );
}

function slotText(slot: PlayerSlotRow, entry: PlayerEntryRow): string {
  const place = slot.kind === 'GROUP' ? `Bảng ${slot.groupCode}` : DRAW_KIND_LABELS[slot.drawKind];
  return `${entry.subEventCode} · ${place}`;
}

function matchMeta(match: PlayerOpenMatch, timeZone: string): string {
  if (!match.tableName && !match.scheduledAt) return 'Chưa xếp lịch';
  return `${match.tableName ?? '—'} · ${match.scheduledAt ? timeInZone(match.scheduledAt, timeZone) : '—'}`;
}

export function PlayerInEventRows({ overview, timeZone, canEditEntries, canScore, onWithdrawEntry, onSlotAction }: PlayerInEventRowsProps) {
  const entryOf = (id: string) => overview.entries.find((entry) => entry.id === id);
  return (
    <>
      <Group title="Đăng ký" empty="Chưa có đăng ký">
        {overview.entries.map((entry) => (
          <Row
            key={entry.id}
            main={
              <>
                <strong>{entry.subEventCode}</strong> · {entry.displayName}
              </>
            }
            meta={
              <Flex gap="small" wrap align="center">
                <Tag color={entry.status === 'CONFIRMED' ? 'green' : undefined} style={{ marginInlineEnd: 0 }}>
                  {ENTRY_STATUS_LABELS[entry.status]}
                </Tag>
                <Tag color={entry.stage === 'QUALIFYING' ? 'purple' : undefined} style={{ marginInlineEnd: 0 }}>
                  {ENTRY_STAGE_LABELS[entry.stage]}
                </Tag>
              </Flex>
            }
            actions={
              canEditEntries && entry.status === 'CONFIRMED' && !entry.inPublishedDraw ? (
                <ConfirmActionButton
                  label="Rút"
                  title={`Rút ${entry.displayName}?`}
                  content="Đăng ký vẫn nằm trong danh sách (hiện mờ) và khôi phục được."
                  okText="Rút"
                  danger
                  buttonProps={{ size: 'small', 'aria-label': `Rút ${entry.displayName} khỏi nội dung ${entry.subEventCode}` }}
                  onConfirm={() => onWithdrawEntry(entry)}
                />
              ) : undefined
            }
          />
        ))}
      </Group>
      <Group title="Vị trí trong nhánh và bảng" empty="Chưa được bốc thăm">
        {overview.slots.map((slot) => {
          const entry = entryOf(slot.entryId);
          if (!entry) return null;
          const published = slot.drawStatus === 'PUBLISHED';
          const label = slot.kind === 'GROUP' ? 'Rút khỏi bảng' : 'Rút khỏi nhánh';
          return (
            <Row
              key={`${slot.drawId}-${slot.positionId ?? slot.groupId}-${slot.entryId}`}
              main={slotText(slot, entry)}
              meta={<StatusTag status={slot.drawStatus} labels={DRAW_STATUS_LABELS} colors={DRAW_STATUS_COLORS} style={{ marginInlineEnd: 0 }} />}
              actions={
                canEditEntries && published && entry.status === 'CONFIRMED' ? (
                  <Button size="small" danger aria-label={`${label}: ${slotText(slot, entry)}`} onClick={() => onSlotAction(slot, entry)}>
                    {label}
                  </Button>
                ) : undefined
              }
            />
          );
        })}
      </Group>
      <Group title="Trận chưa đấu" empty="Không có trận nào đang chờ">
        {overview.openMatches.map((match) => (
          <Row
            key={match.id}
            main={
              <Flex gap="small" align="center" wrap>
                <span>
                  <strong>#{match.matchNo}</strong> · {match.subEventCode}
                </span>
                <StatusTag status={match.status} labels={MATCH_STATUS_LABELS} colors={MATCH_STATUS_COLORS} style={{ marginInlineEnd: 0 }} />
              </Flex>
            }
            meta={matchMeta(match, timeZone)}
            actions={
              canScore && match.ready ? (
                <Link to={resultsLink(match)}>
                  <Button size="small" aria-label={`Xử thua WO trận #${match.matchNo}`}>
                    Xử thua WO
                  </Button>
                </Link>
              ) : undefined
            }
          />
        ))}
      </Group>
    </>
  );
}
