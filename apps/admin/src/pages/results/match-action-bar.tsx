import { useCan } from '@refinedev/core';
import { Button, Flex, theme, Typography } from 'antd';
import type { GameScore } from '@kamito/competition-engine';
import type { LiveScoringMode } from '@kamito/shared';
import { MatchFinishButton } from './match-finish-button';
import { MatchPointScoringLink } from './match-live-point-indicator';
import { resultNoticeText } from './match-result-copy';
import type { MatchDetail } from './match-types';
import type { MatchActions } from './use-match-actions';

interface MatchActionBarProps {
  detail: MatchDetail;
  /** Point-by-point event: offers "Bấm điểm" next to the other tools. */
  liveScoringMode?: LiveScoringMode;
  actions: MatchActions;
  canEnter: boolean;
  /** Why confirming is off, or null when it is on. */
  blockReason: string | null;
  /** Whether "Trận không đấu đủ…" is offered (an umpire only abandons a match that was started). */
  canAbandon: boolean;
  entered: GameScore[];
  /** Fresh `finishedAt` of the latest server copy (the base `detail` keeps its old one while the version stays). */
  finishedAt?: string | null;
  onSubmit: () => void;
  onStarted: () => void;
  onSaved: () => void;
  onUnStart: () => void;
  onAbandon: () => void;
}

const REASON_ID = 'match-confirm-reason';

/** Sticky drawer footer: what confirming does, the secondary tools, and the primary action with its reason when off. */
export function MatchActionBar({ detail, liveScoringMode, actions, canEnter, blockReason, canAbandon, entered, finishedAt, onSubmit, onStarted, onSaved, onUnStart, onAbandon }: MatchActionBarProps) {
  const { token } = theme.useToken();
  const canStart = useCan({ resource: 'matches', action: 'update' }).data?.can ?? false;
  const canConfirm = useCan({ resource: 'matches', action: 'confirm' }).data?.can ?? false;
  const live = detail.status === 'LIVE';
  const startShown = canStart && detail.status === 'SCHEDULED' && canEnter;

  return (
    <Flex
      vertical
      gap="small"
      style={{ position: 'sticky', bottom: 0, zIndex: 1, padding: `${token.paddingSM}px ${token.paddingLG}px`, background: token.colorBgElevated, borderTop: `1px solid ${token.colorBorderSecondary}` }}
    >
      <Typography.Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
        {resultNoticeText(detail)}
      </Typography.Text>
      <Flex wrap gap="small" justify="space-between" align="start">
        <Flex wrap gap="small">
          {canStart && live && (
            <Button disabled={actions.busy} onClick={onUnStart}>
              Hủy bắt đầu
            </Button>
          )}
          <MatchFinishButton row={detail} finishedAt={finishedAt} disabled={actions.busy} />
          {canEnter && <MatchPointScoringLink mode={liveScoringMode} row={detail} />}
          {canConfirm && canEnter && canAbandon && (
            <Button type="text" onClick={onAbandon}>
              Trận không đấu đủ…
            </Button>
          )}
        </Flex>
        <Flex vertical align="flex-end" gap={4}>
          <Flex wrap gap="small" justify="flex-end">
            {canStart && live && (
              <Button disabled={actions.busy || entered.length === 0} onClick={() => void actions.saveProgress(detail.version, entered).then((response) => response && onSaved())}>
                Lưu nháp
              </Button>
            )}
            {canConfirm && (
              <Button type={startShown ? 'default' : 'primary'} disabled={!canEnter || blockReason !== null || (startShown && actions.busy)} loading={!startShown && actions.busy} onClick={onSubmit} aria-describedby={blockReason ? REASON_ID : undefined}>
                Xác nhận kết quả
              </Button>
            )}
            {startShown && (
              <Button type="primary" loading={actions.busy} onClick={() => void actions.start(detail.version).then((response) => response && onStarted())}>
                Bắt đầu
              </Button>
            )}
          </Flex>
          {canConfirm && blockReason && (
            <Typography.Text id={REASON_ID} type="secondary" style={{ fontSize: token.fontSizeSM, textAlign: 'right' }}>
              {blockReason}
            </Typography.Text>
          )}
        </Flex>
      </Flex>
    </Flex>
  );
}
