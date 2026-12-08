import { useCan } from '@refinedev/core';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Flex, Result, Skeleton, theme } from 'antd';
import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router';
import { apiFetch } from '../../api/http-client';
import { useConfirmAction } from '../../components/confirm-action-button';
import { resultsLink } from '../dashboard/pending-match-status';
import { browserStorage } from '../results/match-draft-storage';
import { matchDetailKey, sideName, type MatchDetail } from '../results/match-types';
import { useDrawerBackGuard } from '../results/use-drawer-back-guard';
import { useMatchActions } from '../results/use-match-actions';
import { useMatchFinish } from '../results/use-match-finish';
import { readSwapped, writeSwapped } from './live-point-queue-storage';
import { orient } from './live-point-view';
import { UmpireAlertOverlay, UmpireAlertSlot } from './umpire-alert-slot';
import { UmpireEditGameModal } from './umpire-edit-game-modal';
import { UmpireFinishBar } from './umpire-finish-bar';
import { HeldAlert } from './umpire-held-alert';
import { UmpireGamesStrip } from './umpire-games-strip';
import { UmpireScoreToolbar } from './umpire-score-toolbar';
import { UmpireSideColumn } from './umpire-side-column';
import { UmpireStatusLine } from './umpire-status-line';
import { useLivePointQueue } from './use-live-point-queue';
import { useUmpireTabOwner } from './use-umpire-tab-owner';
import styles from './umpire-scoring.module.css';

const matchTitle = (m: MatchDetail) => [`Trận #${m.matchNo}`, m.subEventName ?? m.subEventCode, m.tableName ?? m.tableCode].filter(Boolean).join(' · ');
const LEAVE_TEXTS = { title: 'Còn điểm chưa gửi', okText: 'Rời trang', cancelText: 'Ở lại', danger: false };

/** Full-screen point scoring for one match on the umpire's phone (Event.liveScoringMode = POINT). One tab per match may tap. */
export function UmpireScoringPage() {
  const { id = '' } = useParams();
  const owner = useUmpireTabOwner(id);
  if (owner === 'checking') return <div className={styles.page}><Skeleton active /></div>;
  if (owner === 'other') {
    return (
      <div className={styles.page}>
        <Result status="info" title="Trận này đang mở ở tab khác" subTitle="Chỉ một tab được bấm điểm để không mất điểm. Đóng tab kia hoặc quay lại tab đó; trang này sẽ tự mở lại khi tab kia đóng." extra={<Link to="/results"><Button size="large">Màn nhập tỷ số</Button></Link>} />
      </div>
    );
  }
  return <UmpireScoringBody key={id} id={id} />;
}

function UmpireScoringBody({ id }: { id: string }) {
  const { token } = theme.useToken();
  const confirmAction = useConfirmAction();
  const canConfirm = useCan({ resource: 'matches', action: 'confirm' }).data?.can ?? false;
  const live = useLivePointQueue(id);
  const actions = useMatchActions(id);
  const detail = useQuery({ queryKey: matchDetailKey(id), queryFn: async () => (await apiFetch<{ data: MatchDetail }>(`/admin/matches/${encodeURIComponent(id)}`)).data });
  const cancelFinish = useMatchFinish({ id, eventId: detail.data?.eventId ?? '' }, true);
  const [swapped, setSwapped] = useState(() => readSwapped(browserStorage(), id));
  const [editing, setEditing] = useState(false);
  useDrawerBackGuard(() => live.unsentCount() > 0, () => undefined, () => live.held > 0 ? `Còn ${live.held} điểm đang giữ trên máy, chưa gửi (trận đã báo kết thúc). Chúng vẫn được giữ; bạn chọn gửi hoặc bỏ khi mở lại trang này.` : `Còn ${live.unsentCount()} thao tác chưa gửi. Chúng được giữ trên máy và sẽ gửi khi bạn mở lại trang này.`, LEAVE_TEXTS);
  // A confirm that lost to the desk (version moved): read the match again instead of showing a stale banner.
  useEffect(() => {
    if (actions.problem?.kind === 'conflict') void live.reload();
  }, [actions.problem]);

  const { server, view } = live;
  const match = detail.data;
  const retry = () => void Promise.all([live.reload(), detail.refetch()]);
  if ((live.loadError && !server) || (detail.isError && !match)) {
    return <Result status="warning" title="Không tải được trận" subTitle={live.loadError ?? 'Kiểm tra mạng rồi thử lại.'} extra={<Button size="large" type="primary" onClick={retry}>Thử lại</Button>} />;
  }
  if (!server || !view || !match) return <div className={styles.page}><Skeleton active /></div>;

  const names = orient(swapped, sideName(match.side1), sideName(match.side2));
  const shown = view.current ?? (view.games.length > 0 ? { gameNo: view.games.length, ...view.games[view.games.length - 1]! } : null);
  const points = orient(swapped, shown?.score1 ?? null, shown?.score2 ?? null);
  const won = orient(swapped, view.gamesWon[0], view.gamesWon[1]);
  const official = server.status === 'OFFICIAL';
  const winnerName = view.gamesWon[0] > view.gamesWon[1] ? sideName(match.side1) : sideName(match.side2);
  const idle = live.pending === 0 && !live.sending;
  const open = server.canEnter && !official && !view.uncertain && live.block !== 'stopped';
  const vars = {
    '--u-page': token.colorBgLayout, '--u-text': token.colorText, '--u-muted': token.colorTextSecondary, '--u-warn': token.colorWarningText, '--u-focus': token.colorPrimary,
    '--u-a': token.colorPrimary, '--u-a-bg': token.colorPrimaryBg, '--u-a-active': token.colorPrimaryBgHover,
    '--u-b': token.colorInfo, '--u-b-bg': token.colorInfoBg, '--u-b-active': token.colorInfoBgHover,
  } as CSSProperties;

  // Same rule as the "Hủy kết thúc" button below.
  const canFinish = server.status === 'LIVE' && server.canEnter && match.canEnter !== false && live.block !== 'stopped';
  const held = live.held > 0 ? { count: live.held, canCancel: canFinish, busy: cancelFinish.busy, onCancelFinish: () => void cancelFinish.run().then(() => live.reload()), onDiscard: live.discardHeld } : null;
  const alertProps = { problem: actions.problem?.text ?? null, notice: live.notice, block: live.held > 0 ? null : live.block, spare: view.decided || official || live.held > 0, onDismissProblem: actions.clearProblem, onDismissNotice: live.dismissNotice };
  const toggleSwap = () => {
    writeSwapped(browserStorage(), id, !swapped);
    setSwapped(!swapped);
  };
  const finish = () =>
    confirmAction({
      title: 'Chốt kết quả?',
      content: `${winnerName} thắng ${view.gamesWon[0]}–${view.gamesWon[1]}. Kết quả sẽ được công bố chính thức.`,
      okText: 'Chốt kết quả',
      onConfirm: async () => {
        const games = server.games.map((game) => ({ score1: game.score1, score2: game.score2 }));
        if (await actions.confirm({ expectedVersion: server.version, resultType: 'NORMAL', games })) await live.reload();
      },
    });

  return (
    <div className={styles.page} style={vars}>
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <Link to={resultsLink(match)} className={styles.back}>← Màn nhập tỷ số</Link>
          <span className={styles.gamesWon}>
            <span className={styles.srOnly}>Ván thắng: </span>
            {won[0]}–{won[1]}
          </span>
        </div>
        <span>{matchTitle(match)}</span>
      </header>
      {/* While taps are held the deciding points exist only on this phone: the held row below is the only message. */}
      {(official || (view.decided && live.held === 0)) && (
        <Alert
          type="success"
          showIcon
          message={official ? 'Kết quả đã được chốt' : 'Trận đã đủ ván thắng'}
          // Under the message, not beside it: two large buttons in the action slot squeezed the message to zero width on a 360px phone.
          description={
            <Flex gap="small" wrap className={styles.bannerButtons}>
              {!official && canConfirm && <Button type="primary" size="large" disabled={!idle} onClick={finish}>Chốt kết quả</Button>}
              <Link to={resultsLink(match)}><Button size="large">Mở màn nhập tỷ số</Button></Link>
            </Flex>
          }
        />
      )}
      <div className={styles.sides}>
        {([0, 1] as const).map((column) => (
          <UmpireSideColumn key={column} name={names[column]} points={points[column]} disabled={live.block !== null} onTap={() => live.tap(orient(swapped, 1 as const, 2 as const)[column])} />
        ))}
        <UmpireAlertOverlay {...alertProps} />
      </div>
      <div className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">
        {shown ? `Ván ${shown.gameNo}: ${names[0]} ${points[0]}, ${names[1]} ${points[1]}` : ''}
      </div>
      <UmpireGamesStrip games={view.games} swapped={swapped} />
      <UmpireScoreToolbar canUndo={open && view.lastSeq > 0} canEdit={open && view.current !== null && live.block !== 'finished'} onUndo={live.undo} onEdit={() => setEditing(true)} onSwap={toggleSwap} />
      {live.held > 0 && held ? <div className={styles.heldRow}><HeldAlert {...held} /></div> : canFinish && <UmpireFinishBar match={match} finishedAt={server.finishedAt !== undefined ? server.finishedAt : match.finishedAt} idle={idle} onDone={() => void live.reload()} />}
      <UmpireStatusLine points={live.points} pending={live.pending} sending={live.sending} offline={live.offline} serverError={live.serverError} held={live.held > 0} />
      <UmpireAlertSlot {...alertProps} />
      {view.current && (
        <UmpireEditGameModal open={editing} gameNo={view.current.gameNo} names={names} initial={[points[0] ?? 0, points[1] ?? 0]} format={server.format} swapped={swapped} onCancel={() => setEditing(false)} onSave={(a, b) => { setEditing(false); live.setGame(a, b); }} />
      )}
    </div>
  );
}
