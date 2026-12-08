import { useCan } from '@refinedev/core';
import { gamesToWin } from '@kamito/competition-engine';
import { Alert, App, Button, Flex, Space, theme } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useConfirmAction } from '../../components/confirm-action-button';
import { AmendScoresModal } from './amend-scores-modal';
import { MatchDrawerNotices } from './match-conflict-panel';
import { GameScoreInputs } from './game-score-inputs';
import type { LiveScoringMode } from '@kamito/shared';
import { MatchAbandonModal } from './match-abandon-modal';
import { MatchActionBar } from './match-action-bar';
import { confirmResultText } from './match-result-copy';
import { MatchLivePointIndicator } from './match-live-point-indicator';
import { MatchDrawerHeader } from './match-drawer-header';
import { MatchOfficialResult } from './match-official-result';
import { ForeignMatchAlert, useAssignedOnly, useForeignMatch } from './match-viewer-scope';
import { sideName, type MatchDetail, type MatchWriteResponse } from './match-types';
import { MatchVersusPanel } from './match-versus-panel';
import { MatchWinnerBox } from './match-winner-box';
import { ReopenPreviewModal } from './reopen-preview-modal';
import { confirmBlockReason, confirmSummary, draftFromDetail } from './score-draft';
import { useAutoSaveProgress } from './use-auto-save-progress';
import { useMatchActions, type ConfirmBody } from './use-match-actions';
import { useScoreDraftState } from './use-score-draft-state';
import { useStoredScoreDraft } from './use-stored-score-draft';

export interface MatchDrawerBodyProps {
  /** The newest server copy; the body works on `base`, the copy the typed draft belongs to. */
  detail: MatchDetail;
  timeZone: string;
  /** The event's point-by-point switch; GAME or missing leaves the drawer as it was. */
  liveScoringMode?: LiveScoringMode;
  onDirtyChange: (dirty: boolean) => void;
  onStarted: () => void;
  onConfirmed: (finishedTableId: string | null) => void;
  onReload: () => Promise<MatchDetail | undefined>;
}

type Dialog = 'abandon' | 'amend' | 'reopen' | null;

export function MatchDrawerBody({ detail: latest, timeZone, liveScoringMode, onDirtyChange, onStarted, onConfirmed, onReload }: MatchDrawerBodyProps) {
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const confirmAction = useConfirmAction();
  const canUpdate = useCan({ resource: 'matches', action: 'update' }).data?.can ?? false;
  const canConfirm = useCan({ resource: 'matches', action: 'confirm' }).data?.can ?? false;
  const canAmend = useCan({ resource: 'matches', action: 'amend' }).data?.can ?? false;
  const canReopen = useCan({ resource: 'matches', action: 'reopen' }).data?.can ?? false;
  const { detail, setBase, draft, setDraft, analysis, dirty, newerElsewhere, reseed } = useScoreDraftState(latest);
  const [dialog, setDialog] = useState<Dialog>(null);
  const actions = useMatchActions(detail.id, setBase);
  const { outcome } = analysis;
  const [amendSeed, setAmendSeed] = useState<typeof analysis.entered>();
  const official = detail.status === 'OFFICIAL';
  // Assigning an umpire does not move the match version, so who umpires comes from the newest server copy, not the typed-on base.
  const foreign = useForeignMatch(latest);
  const assignedOnly = useAssignedOnly();
  const canEnter = !official && detail.ready && !foreign && latest.canEnter !== false;
  const names = { 1: sideName(detail.side1), 2: sideName(detail.side2) };
  const blockReason = canEnter ? confirmBlockReason(draft, analysis) : null;
  const stored = useStoredScoreDraft({ base: detail, draft, dirty, enabled: canEnter && canConfirm, onRestore: setDraft });
  const autoSave = useAutoSaveProgress({
    base: detail,
    analysis,
    enabled: canEnter && canUpdate && canConfirm,
    actions,
    onSaved: (startedMatch) => startedMatch && onStarted(),
  });

  const busy = actions.busy || autoSave.saving;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const saving = () => busy && (void message.info('Đang lưu tỷ số, thử lại sau giây lát'), true);

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const openDialog = (next: Dialog) => {
    actions.clearProblem();
    setAmendSeed(undefined);
    setDialog(next);
  };

  const afterConfirm = (response: MatchWriteResponse | null) => {
    if (!response) return;
    stored.clear();
    setDialog(null);
    onConfirmed(response.data.tableId ?? null);
  };

  // Amend / reopen / un-start change the saved games, so the typed draft is reseeded from the server copy.
  const afterRewrite = (response: MatchWriteResponse | null) => {
    if (!response) return;
    stored.clear();
    setDraft(draftFromDetail(response.data));
    setDialog(null);
    void onReload();
  };

  const submit = () => {
    // A save in flight moves the version: confirm after it lands, never on the old version.
    if (!canConfirm || !canEnter || !outcome.valid || !outcome.winnerSide || saving()) return;
    // The games and the version are the ones the person is looking at; a save that lands meanwhile is handled by the write's own retry.
    const games = analysis.entered;
    const expectedVersion = detail.version;
    confirmAction({
      title: 'Xác nhận kết quả?',
      content: `${confirmSummary(names[outcome.winnerSide], outcome, games)}. ${confirmResultText(detail)}`,
      okText: 'Xác nhận',
      onConfirm: async () => {
        if (busyRef.current) return void message.info('Đang lưu tỷ số, thử lại sau giây lát');
        const body: ConfirmBody = { expectedVersion, resultType: 'NORMAL', games };
        afterConfirm(await actions.confirm(body));
      },
    });
  };

  const unStart = () =>
    confirmAction({
      title: 'Hủy bắt đầu trận?',
      content: 'Các ván đã lưu tạm sẽ bị xóa.',
      okText: 'Hủy bắt đầu',
      danger: true,
      onConfirm: async () => afterRewrite(await actions.unStart(detail.version)),
    });

  // The server copy has moved on: show it instead of the stale typed draft.
  const takeServerCopy = (fresh: MatchDetail | undefined) => {
    if (!fresh) return;
    stored.clear();
    reseed(fresh);
  };
  const reloadFromProblem = async () => {
    actions.clearProblem();
    setDialog(null);
    takeServerCopy(await onReload());
  };
  // The other operator's copy becomes the base, and amend opens with the games typed here.
  const amendMine = () => {
    setBase(latest);
    stored.clear();
    openDialog('amend');
    setAmendSeed(analysis.entered);
  };

  const scored = official ? detail.games1 !== null : analysis.entered.length > 0;
  const shown = official ? { games1: detail.games1 ?? 0, games2: detail.games2 ?? 0 } : outcome;
  const winnerName = official ? (detail.winnerSide ? names[detail.winnerSide] : null) : outcome.valid && outcome.winnerSide ? names[outcome.winnerSide] : null;

  return (
    <Flex vertical>
      <Flex vertical gap="middle" style={{ padding: token.paddingLG }}>
        <MatchDrawerHeader detail={latest} timeZone={timeZone} />
        <MatchDrawerNotices problem={actions.problem} latest={latest} baseVersion={detail.version} typed={analysis.entered} timeZone={timeZone} canAmend={canAmend} dialogOpen={dialog !== null}
          remoteChange={newerElsewhere && dirty} onKeepSaved={() => void reloadFromProblem()} onAmendMine={amendMine} onTakeLatest={() => takeServerCopy(latest)} />
        {!official && !detail.ready && <Alert type="info" showIcon message="Trận chưa đủ hai bên nên chưa nhập được tỷ số" />}
        {!official && detail.ready && foreign && <ForeignMatchAlert umpireName={latest.umpire?.name ?? null} />}
        <MatchLivePointIndicator matchId={detail.id} status={latest.status} mode={liveScoringMode} />
        <MatchVersusPanel side1={detail.side1} side2={detail.side2} games1={shown.games1} games2={shown.games2} scored={scored} />
        {official ? (
          <>
            <MatchOfficialResult detail={detail} names={names} timeZone={timeZone} />
            <Space wrap>
              {canAmend && <Button onClick={() => openDialog('amend')}>Sửa tỷ số</Button>}
              {canReopen && <Button onClick={() => openDialog('reopen')}>Mở lại</Button>}
            </Space>
          </>
        ) : (
          <>
            <GameScoreInputs draft={draft} analysis={analysis} disabled={!canEnter || !canConfirm || (actions.busy && !autoSave.saving)} side1Name={names[1]} side2Name={names[2]}
              format={detail.format} autoFocusFirst={detail.status !== 'SCHEDULED'} onSubmit={submit} onGameDone={autoSave.onGameDone} abandonHint
              onChange={(index, patch) => setDraft((current) => current.map((game, i) => (i === index ? { ...game, ...patch } : game)))} />
            <MatchWinnerBox winnerName={winnerName} bestOf={detail.format.bestOf} gamesNeeded={gamesToWin(detail.format)} />
          </>
        )}
      </Flex>
      {!official && !foreign && (
        <MatchActionBar detail={detail} actions={actions} liveScoringMode={liveScoringMode} canEnter={canEnter} blockReason={blockReason} canAbandon={!assignedOnly || detail.status === 'LIVE'} entered={analysis.entered} finishedAt={latest.finishedAt} onSubmit={submit} onStarted={onStarted}
          onSaved={() => void onReload()} onUnStart={unStart} onAbandon={() => openDialog('abandon')} />
      )}
      {dialog === 'abandon' && (
        <MatchAbandonModal open detail={detail} games={analysis.entered} busy={actions.busy} problem={actions.problem} onReload={() => void reloadFromProblem()}
          onCancel={() => setDialog(null)} onSubmit={(body) => void actions.confirm(body).then(afterConfirm)} />
      )}
      {dialog === 'amend' && (
        <AmendScoresModal detail={detail} actions={actions} onClose={() => setDialog(null)} onAmended={afterRewrite} onReopen={() => openDialog('reopen')} onReload={() => void reloadFromProblem()} initialGames={amendSeed} />
      )}
      {dialog === 'reopen' && (
        <ReopenPreviewModal detail={detail} actions={actions} onClose={() => setDialog(null)} onReopened={afterRewrite} onReload={() => void reloadFromProblem()} />
      )}
    </Flex>
  );
}
