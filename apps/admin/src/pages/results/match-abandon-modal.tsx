import { validateMatchScore, type GameScore } from '@kamito/competition-engine';
import { resultTypesFor } from '@kamito/shared';
import { Alert, Modal, Radio, Space, Typography } from 'antd';
import { useMemo, useState } from 'react';
import { MatchProblemAlert } from './match-problem-alert';
import { sideName, RESULT_TYPE_LABELS, type MatchDetail, type MatchResultType } from './match-types';
import { useAssignedOnly, useMyRole } from './match-viewer-scope';
import { gamesSummary } from './score-draft';
import type { ConfirmBody, MatchProblem } from './use-match-actions';

export type AbandonType = Exclude<MatchResultType, 'NORMAL'>;
const ABANDON_TYPES: AbandonType[] = ['WALKOVER', 'RETIRED', 'DISQUALIFIED'];
const isAbandon = (type: MatchResultType): type is AbandonType => type !== 'NORMAL';

interface MatchAbandonModalProps {
  open: boolean;
  detail: MatchDetail;
  /** Games typed in the drawer; sent for RETIRED / DISQUALIFIED only. */
  games: GameScore[];
  busy: boolean;
  /** Why the last submit failed; shown inside the modal, which stays open. */
  problem: MatchProblem | null;
  onReload: () => void;
  onCancel: () => void;
  onSubmit: (body: ConfirmBody) => void;
  /** Narrows the choices further (a rubber has no disqualification; a whole team only walks over or is disqualified). */
  allowed?: readonly AbandonType[];
}

export function MatchAbandonModal({ open, detail, games, busy, problem, onReload, onCancel, onSubmit, allowed = ABANDON_TYPES }: MatchAbandonModalProps) {
  const role = useMyRole();
  // The types this role may enter, minus a normal result; the first one is the default (retired for an umpire).
  const types = (role ? resultTypesFor(role).filter(isAbandon) : ABANDON_TYPES).filter((type) => allowed.includes(type));
  const [picked, setPicked] = useState<AbandonType | undefined>();
  const resultType = picked && types.includes(picked) ? picked : (types[0] ?? 'WALKOVER');
  const [winnerSide, setWinnerSide] = useState<1 | 2 | undefined>();
  const sentGames = resultType === 'WALKOVER' ? [] : games;
  const outcome = useMemo(
    () => validateMatchScore({ games: sentGames, format: detail.format, resultType, winnerSide }),
    [sentGames, detail.format, resultType, winnerSide],
  );

  // An umpire only records a retirement, and only once a point has been played.
  const needsPlay = useAssignedOnly() && !games.some((game) => game.score1 + game.score2 > 0);
  const only = types.length === 1 ? types[0] : undefined;

  return (
    <Modal
      open={open}
      title={only ? RESULT_TYPE_LABELS[only] : 'Không đến / Bỏ cuộc'}
      okText="Chốt kết quả"
      cancelText="Hủy"
      okButtonProps={{ disabled: !outcome.valid || needsPlay, loading: busy }}
      onCancel={onCancel}
      onOk={() => onSubmit({ expectedVersion: detail.version, resultType, winnerSide, games: sentGames })}
      destroyOnHidden
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        {problem && <MatchProblemAlert problem={problem} onReload={onReload} />}
        {needsPlay && <Typography.Text type="secondary">Chỉ ghi bỏ cuộc khi trận đã đấu.</Typography.Text>}
        <Radio.Group value={resultType} onChange={(event) => setPicked(event.target.value as AbandonType)}>
          <Space direction="vertical">
            {types.map((type) => (
              <Radio key={type} value={type}>
                {RESULT_TYPE_LABELS[type]}
              </Radio>
            ))}
          </Space>
        </Radio.Group>
        <div>
          <Typography.Text strong>Bên thắng</Typography.Text>
          <br />
          <Radio.Group value={winnerSide} onChange={(event) => setWinnerSide(event.target.value as 1 | 2)}>
            <Space direction="vertical">
              <Radio value={1}>{sideName(detail.side1)}</Radio>
              <Radio value={2}>{sideName(detail.side2)}</Radio>
            </Space>
          </Radio.Group>
        </div>
        {resultType !== 'WALKOVER' && (
          <Typography.Text type="secondary">{sentGames.length > 0 ? gamesSummary(sentGames, detail.format) : 'Các ván đã nhập trong khung nhập tỷ số sẽ được gửi kèm.'}</Typography.Text>
        )}
        {winnerSide !== undefined && outcome.issues.length > 0 && (
          <Alert type="error" showIcon message={outcome.issues.map((issue) => issue.message).join('; ')} />
        )}
      </Space>
    </Modal>
  );
}
