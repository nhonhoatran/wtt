import type { GameScore } from '@kamito/competition-engine';
import { Alert, Button, Flex, Space } from 'antd';
import { timeInZone } from '../event-hub/schedule-types';
import { conflictLines } from './match-conflict-text';
import { MatchProblemAlert } from './match-problem-alert';
import { MatchRemoteChangeAlert } from './match-remote-change-alert';
import { RESULT_TYPE_LABELS, type MatchDetail } from './match-types';
import type { MatchProblem } from './use-match-actions';

interface MatchConflictPanelProps {
  /** The copy another operator saved first (the drawer's fresh read after the 409). */
  saved: MatchDetail;
  /** The games typed here. */
  typed: GameScore[];
  timeZone: string;
  /** May amend an official result. */
  canAmend: boolean;
  title: string;
  onKeepSaved: () => void;
  onAmendMine: () => void;
}

/** Two operators disagreed: shows what was saved (and by whom, when) next to what was typed, and the two ways out. */
export function MatchConflictPanel({ saved, typed, timeZone, canAmend, title, onKeepSaved, onAmendMine }: MatchConflictPanelProps) {
  const resultLabel = saved.resultType && saved.resultType !== 'NORMAL' ? RESULT_TYPE_LABELS[saved.resultType] : null;
  const lines = conflictLines({ ...saved, resultLabel }, typed, (iso) => timeInZone(iso, timeZone));
  const official = saved.status === 'OFFICIAL';
  // Amend rewrites games: a walkover, retirement or disqualification has none to amend (it is reopened instead).
  const canAmendMine = official && canAmend && saved.resultType === 'NORMAL';
  return (
    <Flex vertical gap="small">
      {/* The two lines ride in the shared alert as its detail lines. Its action slot sits beside the message and squeezes it to a one-letter column on a phone, so the buttons go right under it. */}
      <MatchProblemAlert problem={{ kind: 'issues', text: title, issues: [lines.saved, lines.typed] }} onReload={onKeepSaved} action={null} />
      <Space wrap>
        <Button size="small" onClick={onKeepSaved}>
          Giữ bản đã lưu
        </Button>
        {canAmendMine && (
          <Button size="small" onClick={onAmendMine}>
            Sửa theo bản của tôi
          </Button>
        )}
      </Space>
      {official && !canAmend && <Alert type="info" showIcon message={`Báo quản trị viên mở lại trận #${saved.matchNo}`} />}
      {official && canAmend && !canAmendMine && <Alert type="info" showIcon message="Mở lại trận để sửa" />}
    </Flex>
  );
}

interface MatchDrawerNoticesProps {
  problem: MatchProblem | null;
  /** The newest server copy the drawer fetched; the base is the one the typed draft belongs to. */
  latest: MatchDetail;
  baseVersion: number;
  typed: GameScore[];
  timeZone: string;
  canAmend: boolean;
  /** A dialog is open: it shows its own problems. */
  dialogOpen: boolean;
  /** Draft is dirty and a newer copy arrived elsewhere. */
  remoteChange: boolean;
  onKeepSaved: () => void;
  onAmendMine: () => void;
  onTakeLatest: () => void;
}

/** The one notice of the drawer body: a conflict panel, another problem, or the remote-change banner (never two at once). */
export function MatchDrawerNotices({ problem, latest, baseVersion, typed, timeZone, canAmend, dialogOpen, remoteChange, onKeepSaved, onAmendMine, onTakeLatest }: MatchDrawerNoticesProps) {
  if (problem && !dialogOpen) {
    // The reconcile read after the 409 is the newer copy; without one (an older server copy) the plain alert stays.
    if (problem.kind === 'conflict' && latest.version > baseVersion) {
      return <MatchConflictPanel saved={latest} typed={typed} timeZone={timeZone} canAmend={canAmend} title={problem.text} onKeepSaved={onKeepSaved} onAmendMine={onAmendMine} />;
    }
    return <MatchProblemAlert problem={problem} onReload={onKeepSaved} />;
  }
  return remoteChange && problem?.kind !== 'conflict' ? <MatchRemoteChangeAlert onReload={onTakeLatest} /> : null;
}
