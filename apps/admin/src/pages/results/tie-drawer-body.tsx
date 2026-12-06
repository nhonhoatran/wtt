import type { RubberView, TieView } from '@kamito/shared';
import { useCan } from '@refinedev/core';
import { Alert, Button, Flex, Space, theme } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useConfirmAction } from '../../components/confirm-action-button';
import { MatchAbandonModal, type AbandonType } from './match-abandon-modal';
import { MatchDrawerHeader } from './match-drawer-header';
import { MatchProblemAlert } from './match-problem-alert';
import { sideName, type MatchDetail, type MatchWriteResponse } from './match-types';
import { MatchVersusPanel } from './match-versus-panel';
import { ForeignMatchAlert, useAssignedOnly, useForeignMatch } from './match-viewer-scope';
import { ReopenPreviewModal } from './reopen-preview-modal';
import { TieLineupEditor } from './tie-lineup-editor';
import { canEnterRubber, lineupsReady, nextRubberWithoutPlayers, rubbersDecided } from './tie-rubber-labels';
import { TieRubberScorePanel } from './tie-rubber-score-panel';
import { TieRubbersTable } from './tie-rubbers-table';
import { useMatchActions } from './use-match-actions';
import { DISCARD_TITLE, TIE_DISCARD_CONTENT } from './use-drawer-back-guard';
import { useTieActions } from './use-tie-actions';

/** A whole team is walked over or disqualified only before any rubber starts, and without games (the API refuses otherwise). */
const TIE_ABANDON_TYPES: readonly AbandonType[] = ['WALKOVER', 'DISQUALIFIED'];

export interface TieDrawerBodyProps {
  /** The newest server copy of the tie. */
  detail: MatchDetail;
  tie: TieView;
  timeZone: string;
  onDirtyChange: (dirty: boolean, source?: 'score' | 'lineup') => void;
  onConfirmed: (finishedTableId: string | null) => void;
  onReload: () => Promise<MatchDetail | undefined>;
}

type Dialog = 'abandon' | 'reopen' | null;

/** The score drawer of a team tie: both orders of play, the rubbers in order, and one rubber's score at a time. */
export function TieDrawerBody({ detail, tie, timeZone, onDirtyChange, onConfirmed, onReload }: TieDrawerBodyProps) {
  const { token } = theme.useToken();
  const canUpdate = useCan({ resource: 'matches', action: 'update' }).data?.can ?? false;
  const canConfirm = useCan({ resource: 'matches', action: 'confirm' }).data?.can ?? false;
  const canAmend = useCan({ resource: 'matches', action: 'amend' }).data?.can ?? false;
  const canReopen = useCan({ resource: 'matches', action: 'reopen' }).data?.can ?? false;
  const foreign = useForeignMatch(detail);
  const assignedOnly = useAssignedOnly();
  // The version this drawer last wrote or loaded: a newer one from elsewhere makes the next write a conflict, not an overwrite.
  const [base, setBase] = useState(detail.version);
  const [openNumber, setOpenNumber] = useState<number | null>(() => tie.rubbers.find((rubber) => rubber.state === 'LIVE')?.number ?? null);
  const [reloads, setReloads] = useState(0);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [hasDirtyLineup, setHasDirtyLineup] = useState(false);
  const dirtyScore = useRef(false);
  const dirtyLineupSides = useRef(new Set<1 | 2>());
  const landed = (data: MatchDetail) => setBase(data.version);
  const actions = useTieActions(detail.id, detail.eventId, landed);
  const matchActions = useMatchActions(detail.id, landed);

  const official = detail.status === 'OFFICIAL';
  const canEnter = canUpdate && !official && detail.ready && !foreign && detail.canEnter !== false;
  const ready = lineupsReady(tie);
  const started = tie.rubbers.some((rubber) => rubber.state === 'LIVE' || rubber.state === 'OFFICIAL');
  const names = { 1: sideName(detail.side1), 2: sideName(detail.side2) };
  const enterRubber = (rubber: RubberView) => canEnter && ready && (rubber.state !== 'SCHEDULED' || !hasDirtyLineup) && canEnterRubber(rubber, tie, canAmend);
  const opened = tie.rubbers.find((rubber) => rubber.number === openNumber);
  // The next rubber is a free pair nobody picked yet, or a reopened tie still decided that closes again by a re-confirm.
  const pairMissing = ready && !official ? nextRubberWithoutPlayers(tie) : null;
  const reconfirm = canEnter && canAmend && rubbersDecided(tie);

  const confirmAction = useConfirmAction();
  const dirty = useRef(false);
  const reportDirty = useCallback(
    (value: boolean, source: 'score' | 'lineup') => {
      onDirtyChange(value, source);
    },
    [onDirtyChange],
  );
  const setScoreDirty = useCallback((value: boolean) => {
    dirtyScore.current = value;
    dirty.current = value || dirtyLineupSides.current.size > 0;
    reportDirty(value, 'score');
  }, [reportDirty]);
  const setLineupDirty = useCallback((side: 1 | 2, value: boolean) => {
    if (value) dirtyLineupSides.current.add(side);
    else dirtyLineupSides.current.delete(side);
    setHasDirtyLineup(dirtyLineupSides.current.size > 0);
    dirty.current = dirtyScore.current || dirtyLineupSides.current.size > 0;
    reportDirty(dirtyLineupSides.current.size > 0, 'lineup');
  }, [reportDirty]);
  useEffect(() => () => {
    reportDirty(false, 'score');
    reportDirty(false, 'lineup');
  }, [reportDirty]);
  // Opening another rubber drops the games typed in the open one: ask first, as the drawer's own moves do.
  const openRubber = (number: number) => {
    if (number === openNumber) return;
    // Switching panels only drops the rubber score draft; an unsaved order stays in its editor.
    if (!dirtyScore.current) return setOpenNumber(number);
    confirmAction({ title: DISCARD_TITLE, content: TIE_DISCARD_CONTENT, okText: 'Bỏ và chuyển trận', danger: true, onConfirm: async () => setOpenNumber(number) });
  };

  const reload = async () => {
    actions.clearProblem();
    const fresh = await onReload();
    if (fresh) setBase(fresh.version);
    setReloads((count) => count + 1);
  };

  // After a rubber is confirmed the drawer stays on the tie and opens the next rubber; a decided tie hands over like a match.
  const onWritten = (data: MatchDetail, confirmed: boolean) => {
    if (!confirmed) return;
    if (data.status === 'OFFICIAL') return onConfirmed(data.tableId ?? null);
    setOpenNumber(data.tie?.nextRubber ?? null);
  };
  const afterTieWrite = (response: MatchWriteResponse | null, confirmed: boolean) => {
    if (!response) return;
    setDialog(null);
    if (confirmed) onConfirmed(response.data.tableId ?? null);
    else void reload();
  };

  return (
    <Flex vertical gap="middle" style={{ padding: token.paddingLG }}>
      <MatchDrawerHeader detail={detail} timeZone={timeZone} />
      {actions.conflictText && <MatchProblemAlert problem={{ kind: 'conflict', text: actions.conflictText }} onReload={() => void reload()} />}
      {!official && !detail.ready && <Alert type="info" showIcon message="Trận chưa đủ hai bên nên chưa nhập được tỷ số" />}
      {!official && detail.ready && foreign && <ForeignMatchAlert umpireName={detail.umpire?.name ?? null} />}
      <MatchVersusPanel side1={detail.side1} side2={detail.side2} games1={tie.score1} games2={tie.score2} scored={started || official} caption="Tính theo số trận thắng" />
      {!official && detail.ready && !ready && <Alert type="info" showIcon message="Nhập thứ tự thi đấu của hai đội trước khi nhập tỷ số" />}
      {pairMissing !== null && <Alert type="info" showIcon message={`Chọn cặp đôi (Đôi 1, Đôi 2) của hai đội trước trận ${pairMissing}`} />}
      {reconfirm && <Alert type="info" showIcon message="Chốt lại một trận con để đóng trận đồng đội" />}
      {!official && hasDirtyLineup && tie.rubbers.some((rubber) => rubber.state === 'SCHEDULED') && <Alert type="info" showIcon message="Lưu thứ tự thi đấu trước khi nhập trận con mới" />}
      {detail.ready && (
        <TieLineupEditor
          key={reloads}
          tie={tie}
          names={names}
          editable={canEnter}
          busy={actions.busy}
          onSave={(side, slots) => void actions.saveLineup({ side, slots, expectedVersion: base })}
          onDirtyChange={setLineupDirty}
          onSetSides={(abcSide) => void actions.setSides({ abcSide, expectedVersion: base })}
        />
      )}
      <TieRubbersTable rubbers={tie.rubbers} names={names} canEnter={enterRubber} onOpen={openRubber} />
      {opened && (
        <TieRubberScorePanel
          key={`${opened.number}:${reloads}`}
          detail={detail}
          rubber={opened}
          baseVersion={base}
          editable={enterRubber(opened)}
          actions={actions}
          onDirtyChange={setScoreDirty}
          onWritten={onWritten}
          onReload={() => void reload()}
        />
      )}
      <Space wrap>
        {/* Whole-team and rubber abandon actions have separate labels; the whole-team action only applies before a rubber starts. */}
        {canConfirm && canEnter && !assignedOnly && !started && !(opened && enterRubber(opened)) && (
          <Button type="text" onClick={() => setDialog('abandon')}>
            Cả đội không đấu đủ…
          </Button>
        )}
        {official && canReopen && <Button onClick={() => setDialog('reopen')}>Mở lại</Button>}
      </Space>
      {dialog === 'abandon' && (
        <MatchAbandonModal
          open
          detail={{ ...detail, version: base }}
          games={[]}
          busy={matchActions.busy}
          problem={matchActions.problem}
          allowed={TIE_ABANDON_TYPES}
          onReload={() => void reload()}
          onCancel={() => setDialog(null)}
          onSubmit={(body) => void matchActions.confirm(body).then((response) => afterTieWrite(response, true))}
        />
      )}
      {dialog === 'reopen' && (
        <ReopenPreviewModal detail={detail} actions={matchActions} onClose={() => setDialog(null)} onReopened={(response) => afterTieWrite(response, false)} onReload={() => void reload()} />
      )}
    </Flex>
  );
}
