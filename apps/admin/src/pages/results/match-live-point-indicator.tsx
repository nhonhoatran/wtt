import { useCan } from '@refinedev/core';
import { useQuery } from '@tanstack/react-query';
import type { AdminLiveState, LiveScoringMode } from '@kamito/shared';
import { Alert, Button } from 'antd';
import { Link } from 'react-router';
import { apiFetch } from '../../api/http-client';
import type { MatchListItem } from './match-types';

const DESK_REFRESH_MS = 5000;

type PointRow = Pick<MatchListItem, 'id' | 'status' | 'canEnter'>;

/** The umpire's phone scores this match point by point. Offered only in POINT events, on a match the viewer may score. */
export const pointScoringOpen = (mode: LiveScoringMode | undefined, row: PointRow): boolean => mode === 'POINT' && row.canEnter !== false && (row.status === 'SCHEDULED' || row.status === 'LIVE');

/** "Bấm điểm": opens the umpire's full-screen scoring page (the desk may use it too; its save keeps working as an override). */
export function MatchPointScoringLink({ mode, row, size }: { mode: LiveScoringMode | undefined; row: PointRow & { ready?: boolean }; size?: 'small' }) {
  const canWrite = useCan({ resource: 'matches', action: 'update' }).data?.can ?? false;
  if (!canWrite || row.ready === false || !pointScoringOpen(mode, row)) return null;
  return (
    <Link to={`/umpire/matches/${encodeURIComponent(row.id)}`} onClick={(event) => event.stopPropagation()}>
      <Button size={size}>Bấm điểm</Button>
    </Link>
  );
}

/** Desk drawer line while an umpire is tapping: the game in play, read every 5 s as a background request. POINT + LIVE only. */
export function MatchLivePointIndicator({ matchId, status, mode }: { matchId: string; status: PointRow['status']; mode: LiveScoringMode | undefined }) {
  const enabled = mode === 'POINT' && status === 'LIVE';
  const live = useQuery({
    queryKey: ['admin-match-live', matchId],
    enabled,
    // An error (403, 404, a down server) ends the polling instead of hammering it every 5 s.
    refetchInterval: (query) => (query.state.status === 'error' ? false : DESK_REFRESH_MS),
    retry: false,
    queryFn: async () => (await apiFetch<{ data: AdminLiveState }>(`/admin/matches/${encodeURIComponent(matchId)}/live`, { background: true })).data,
  });
  const current = live.data?.current;
  if (!enabled || !current || (live.data?.lastSeq ?? 0) === 0) return null;
  return <Alert type="info" showIcon role="status" message={`Trọng tài đang bấm điểm · Ván ${current.gameNo}: ${current.score1}–${current.score2}`} />;
}
