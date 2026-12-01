import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Drawer, Flex, Result, Skeleton, theme, Typography } from 'antd';
import { useCallback, useEffect, useRef } from 'react';
import { apiFetch } from '../../api/http-client';
import { useConfirmAction } from '../../components/confirm-action-button';
import { browserStorage, clearStoredDraft, sweepExpiredDrafts } from './match-draft-storage';
import { MatchDrawerBody } from './match-drawer-body';
import type { MatchNavigation } from './match-navigation';
import { matchDetailKey, type MatchDetail } from './match-types';
import { DISCARD_CONTENT, DISCARD_TITLE, useDrawerBackGuard } from './use-drawer-back-guard';

/** Wide enough for the grid beside the list on a desktop, full screen on a phone. */
const DRAWER_WIDTH = 'min(720px, 100vw)';

interface MatchScoreDrawerProps {
  matchId: string | null;
  eventId: string;
  timeZone: string;
  navigation: (MatchNavigation & { scope: string }) | null;
  onNavigate: (direction: 'prev' | 'next') => void;
  onClose: () => void;
  onForeignMatch: () => void;
  onStarted: () => void;
  onConfirmed: (finishedTableId: string | null) => void;
  onReload: () => void;
}

export function MatchScoreDrawer({ matchId, eventId, timeZone, navigation, onNavigate, onClose, onForeignMatch, onStarted, onConfirmed, onReload }: MatchScoreDrawerProps) {
  const { token } = theme.useToken();
  const confirmAction = useConfirmAction();
  const queryClient = useQueryClient();
  const dirty = useRef(false);
  useEffect(() => sweepExpiredDrafts(browserStorage()), []);
  const setDirty = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);
  // A closed or switched match is no longer dirty, even when its body went away without saying so.
  useEffect(
    () => () => {
      dirty.current = false;
    },
    [matchId],
  );
  useDrawerBackGuard(
    () => dirty.current,
    () => {
      if (matchId) clearStoredDraft(browserStorage(), matchId);
    },
  );
  const detail = useQuery({
    queryKey: matchDetailKey(matchId),
    enabled: matchId !== null,
    refetchOnWindowFocus: true,
    // Refetches while the drawer is open are background reads: they must not count as admin activity (the first load is the person's).
    queryFn: async () => {
      const background = queryClient.getQueryData(matchDetailKey(matchId)) !== undefined;
      return (await apiFetch<{ data: MatchDetail }>(`/admin/matches/${encodeURIComponent(matchId ?? '')}`, { background })).data;
    },
  });
  const match = detail.data;
  const foreign = match !== undefined && match.eventId !== eventId;
  const foreignRef = useRef(onForeignMatch);
  foreignRef.current = onForeignMatch;
  useEffect(() => {
    if (foreign) foreignRef.current();
  }, [foreign, match?.id]);

  const reload = async () => {
    onReload();
    return (await detail.refetch()).data;
  };

  const guarded = (okText: string, proceed: () => void) => {
    if (!dirty.current) return proceed();
    confirmAction({
      title: DISCARD_TITLE,
      content: DISCARD_CONTENT,
      okText,
      danger: true,
      onConfirm: async () => {
        if (matchId) clearStoredDraft(browserStorage(), matchId);
        proceed();
      },
    });
  };
  const go = (direction: 'prev' | 'next') => guarded('Bỏ và chuyển trận', () => onNavigate(direction));
  const close = () => guarded('Bỏ và đóng', onClose);

  const title = navigation ? (
    <Flex wrap align="center" gap="small">
      <Typography.Text strong>{`Trận ${navigation.position}/${navigation.total} ${navigation.scope}`}</Typography.Text>
      <Button size="small" icon={<LeftOutlined />} disabled={!navigation.prev} onClick={() => go('prev')}>
        Trận trước
      </Button>
      <Button size="small" disabled={!navigation.next} onClick={() => go('next')}>
        Trận sau <RightOutlined />
      </Button>
    </Flex>
  ) : (
    'Nhập tỷ số'
  );

  return (
    <Drawer open={matchId !== null} onClose={close} width={DRAWER_WIDTH} title={title} styles={{ body: { padding: 0 } }} destroyOnHidden>
      {detail.isError && <Result status="error" title="Không tải được trận" extra={<Button onClick={() => void reload()}>Tải lại</Button>} />}
      {detail.isLoading && <Skeleton active style={{ padding: token.paddingLG }} />}
      {match && !foreign && <MatchDrawerBody key={match.id} detail={match} timeZone={timeZone} onDirtyChange={setDirty} onStarted={onStarted} onConfirmed={onConfirmed} onReload={reload} />}
    </Drawer>
  );
}
