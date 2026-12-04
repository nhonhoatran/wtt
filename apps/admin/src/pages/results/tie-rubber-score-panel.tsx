import { gamesToWin } from '@kamito/competition-engine';
import type { RubberView, SaveRubberBody } from '@kamito/shared';
import { useCan } from '@refinedev/core';
import { Alert, Button, Flex, theme, Typography } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useConfirmAction } from '../../components/confirm-action-button';
import { GameScoreInputs } from './game-score-inputs';
import { MatchAbandonModal, type AbandonType } from './match-abandon-modal';
import { confirmResultText } from './match-result-copy';
import { RESULT_TYPE_LABELS, type MatchDetail } from './match-types';
import { MatchWinnerBox } from './match-winner-box';
import { useAssignedOnly } from './match-viewer-scope';
import { analyzeDraft, confirmBlockReason, confirmSummary, draftFromDetail, sameDraft, type GameDraft } from './score-draft';
import { rubberPlayersText } from './tie-rubber-labels';
import type { TieActions } from './use-tie-actions';

/** A rubber has no disqualification; the role narrows further (an umpire records a retirement only). */
const RUBBER_ABANDON_TYPES: readonly AbandonType[] = ['RETIRED', 'WALKOVER'];
const REASON_ID = 'rubber-confirm-reason';

interface TieRubberScorePanelProps {
  /** The tie; its format is each rubber's format. */
  detail: MatchDetail;
  rubber: RubberView;
  /** The tie version this panel writes on: a write by someone else since then is a conflict. */
  baseVersion: number;
  /** The rubber may be scored here now; otherwise its games are shown read-only. */
  editable: boolean;
  actions: TieActions;
  onDirtyChange: (dirty: boolean) => void;
  onWritten: (detail: MatchDetail, confirmed: boolean) => void;
  /** Reload the tie after a version conflict (the drawer's "Tải lại"). */
  onReload: () => void;
}

const draftOf = (detail: MatchDetail, rubber: RubberView): GameDraft[] => draftFromDetail({ ...detail, games: rubber.games.map((game, index) => ({ number: index + 1, ...game })) });

/** One rubber's score under the rubbers table: the games grid and winner box of the match drawer, wired to the rubber route. */
export function TieRubberScorePanel({ detail, rubber, baseVersion, editable, actions, onDirtyChange, onWritten, onReload }: TieRubberScorePanelProps) {
  const { token } = theme.useToken();
  const confirmAction = useConfirmAction();
  const titleRef = useRef<HTMLSpanElement>(null);
  const canConfirm = useCan({ resource: 'matches', action: 'confirm' }).data?.can ?? false;
  const assignedOnly = useAssignedOnly();
  const [draft, setDraft] = useState(() => draftOf(detail, rubber));
  const [abandoning, setAbandoning] = useState(false);
  const analysis = useMemo(() => analyzeDraft(draft, detail.format), [draft, detail.format]);
  const { outcome } = analysis;
  const { number } = rubber;
  const players = { 1: rubberPlayersText(rubber.side1Players), 2: rubberPlayersText(rubber.side2Players) };
  const official = rubber.state === 'OFFICIAL';
  const dirty = !sameDraft(draft, draftOf(detail, rubber));
  const remoteDraft = draft.flatMap((game, index) => game.a || game.b ? [`Ván ${index + 1}: ${game.a || '–'}–${game.b || '–'}`] : []).join(' · ');
  const partialGame = draft.findIndex((game) => (game.a === '') !== (game.b === ''));
  const blockReason = editable ? partialGame >= 0 ? `Nhập đủ điểm hai bên ở ván ${partialGame + 1} để lưu hoặc chốt` : confirmBlockReason(draft, analysis) : null;

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  useEffect(() => {
    const title = titleRef.current;
    if (!title) return;
    title.scrollIntoView({ block: 'nearest' });
    title.focus({ preventScroll: true });
  }, [rubber.number]);

  const write = async (body: Omit<SaveRubberBody, 'expectedVersion'>) => {
    const response = await actions.saveRubber(number, { ...body, expectedVersion: baseVersion });
    if (!response) return;
    setAbandoning(false);
    onWritten(response.data, body.confirm);
  };

  const submit = () => {
    if (!canConfirm || !editable || partialGame >= 0 || !outcome.valid || !outcome.winnerSide || actions.busy) return;
    const games = analysis.entered;
    confirmAction({
      title: 'Xác nhận kết quả?',
      content: `${confirmSummary(players[outcome.winnerSide], outcome, games)}. ${confirmResultText(detail)}`,
      okText: 'Xác nhận',
      onConfirm: () => write({ games, resultType: 'NORMAL', confirm: true }),
    });
  };

  // Abandon names the rubber's players as the sides to pick a winner from.
  const named = (side: MatchDetail['side1'], name: string) => side && { ...side, displayName: name };
  const rubberDetail = { ...detail, version: baseVersion, side1: named(detail.side1, players[1]), side2: named(detail.side2, players[2]) };

  return (
    <Flex vertical gap="middle" style={{ padding: token.padding, border: `1px solid ${token.colorBorderSecondary}`, borderRadius: token.borderRadiusLG }}>
      {!editable && dirty && (
        <Alert
          type="warning"
          showIcon
          message="Trận đã được cập nhật trên thiết bị khác; bản nháp chưa lưu vẫn được giữ lại."
          description={remoteDraft}
          action={<Button size="small" onClick={onReload}>Tải lại, bỏ bản nháp</Button>}
        />
      )}
      <Typography.Text ref={titleRef} id="tie-rubber-score-title" tabIndex={-1} strong style={{ overflowWrap: 'anywhere' }}>{`Trận ${number} · ${players[1]} – ${players[2]}`}</Typography.Text>
      {editable ? (
        <>
          <GameScoreInputs
            draft={draft}
            analysis={analysis}
            disabled={!canConfirm || actions.busy}
            side1Name={players[1]}
            side2Name={players[2]}
            format={detail.format}
            autoFocusFirst={rubber.state !== 'SCHEDULED'}
            onSubmit={submit}
            abandonHint
            onChange={(index, patch) => setDraft((current) => current.map((game, i) => (i === index ? { ...game, ...patch } : game)))}
          />
          <MatchWinnerBox winnerName={outcome.valid && outcome.winnerSide ? players[outcome.winnerSide] : null} bestOf={detail.format.bestOf} gamesNeeded={gamesToWin(detail.format)} />
        </>
      ) : (
        // Viewed only: the result as text, as an official match shows it (MatchOfficialResult).
        <Flex vertical gap="small">
          {rubber.winnerSide && (
            <Typography.Text strong>
              {`Người thắng: ${players[rubber.winnerSide]} (${rubber.games1}–${rubber.games2})`}
              {rubber.resultType && rubber.resultType !== 'NORMAL' && rubber.resultType !== 'BYE' ? ` · ${RESULT_TYPE_LABELS[rubber.resultType]}` : ''}
            </Typography.Text>
          )}
          {rubber.games.map((game, index) => (
            <Typography.Text key={index}>{`Ván ${index + 1}: ${game.score1}–${game.score2}`}</Typography.Text>
          ))}
        </Flex>
      )}
      {editable && canConfirm && (
        <Flex wrap gap="small" justify="space-between" align="start">
          <Flex wrap gap="small">
            {(!assignedOnly || rubber.state === 'LIVE') && (
              <Button type="text" onClick={() => setAbandoning(true)}>
                Trận không đấu đủ…
              </Button>
            )}
          </Flex>
          <Flex vertical align="flex-end" gap={4}>
            <Flex wrap gap="small" justify="flex-end">
              {/* Nothing typed, nothing saved: an empty save would start the rubber and lock its players for good. */}
              {!official && (
                <Button disabled={actions.busy || !dirty || partialGame >= 0} onClick={() => void write({ games: analysis.entered, resultType: 'NORMAL', confirm: false })}>
                  Lưu
                </Button>
              )}
              <Button type="primary" disabled={blockReason !== null} loading={actions.busy} onClick={submit} aria-describedby={blockReason ? REASON_ID : undefined}>
                {`Chốt trận ${number}`}
              </Button>
            </Flex>
            {blockReason && (
              <Typography.Text id={REASON_ID} type="secondary" style={{ fontSize: token.fontSizeSM, textAlign: 'right' }}>
                {blockReason}
              </Typography.Text>
            )}
          </Flex>
        </Flex>
      )}
      {abandoning && (
        <MatchAbandonModal
          open
          detail={rubberDetail}
          games={analysis.entered}
          busy={actions.busy}
          // A version conflict sends no toast: show it inside the modal, which covers the drawer's own alert.
          problem={actions.conflictText ? { kind: 'conflict', text: actions.conflictText } : null}
          allowed={RUBBER_ABANDON_TYPES}
          onReload={() => {
            setAbandoning(false);
            onReload();
          }}
          onCancel={() => setAbandoning(false)}
          onSubmit={(body) => void write({ games: body.games, resultType: body.resultType as SaveRubberBody['resultType'], winnerSide: body.winnerSide ?? null, confirm: true })}
        />
      )}
    </Flex>
  );
}
