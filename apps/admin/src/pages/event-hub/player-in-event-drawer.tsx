import { App, Button, Drawer, Flex, Select, Skeleton, Spin, Typography, theme } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { ApiError, apiFetch } from '../../api/http-client';
import { showWarnings, warningsOf } from '../../api/write-warnings';
import { DrawEntryActionModal, type DrawActionTarget } from './draw-entry-action-modal';
import { PlayerCheckInTag } from './player-check-in-tag';
import { PlayerInEventRows } from './player-in-event-rows';
import { timeInZone } from './schedule-types';
import { useDrawCall } from './use-draw-call';
import {
  eventPlayerLabel,
  useEventPlayerOverview,
  useEventPlayerSearch,
  usePlayerCheckIn,
  useRefreshHub,
  type PlayerEntryRow,
  type PlayerSlotRow,
  usePlayerConsole,
} from './use-player-in-event';

/** Same width as the score drawer (results/match-score-drawer.tsx, not exported): beside the list on a desktop, full screen on a phone. */
const DRAWER_WIDTH = 'min(720px, 100vw)';

interface PlayerInEventDrawerProps {
  eventId: string;
  timeZone: string;
  canEditEntries: boolean;
  canCheckIn: boolean;
  console: ReturnType<typeof usePlayerConsole>;
}

interface SlotAction {
  target: DrawActionTarget;
  data: { id: string; version: number; subEventId: string; positions: [] };
}

const NO_DRAW: SlotAction['data'] = { id: '', version: 0, subEventId: '', positions: [] };

const checkInText = (checkIn: { at: string; byName: string | null }, timeZone: string) =>
  `Có mặt lúc ${timeInZone(checkIn.at, timeZone)}${checkIn.byName ? ` · ${checkIn.byName}` : ''}`;

function toActionTarget(slot: PlayerSlotRow, entry: PlayerEntryRow): SlotAction {
  const brief = { id: entry.id, seed: entry.seed, status: entry.status, stage: entry.stage, type: entry.type, displayName: entry.displayName, players: entry.players };
  const data = { id: slot.drawId, version: slot.drawVersion, subEventId: slot.subEventId, positions: [] as [] };
  if (slot.kind === 'GROUP') return { target: { mode: 'group-member', entry: brief }, data };
  return { target: { mode: 'cell', positionId: slot.positionId ?? '', entry: brief }, data };
}

/** One search, then every entry, draw slot and open match of the player with its action; check-in sits at the top. */
export function PlayerInEventDrawer({ eventId, timeZone, canEditEntries, canCheckIn, console: state }: PlayerInEventDrawerProps) {
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const [text, setText] = useState('');
  const [slotAction, setSlotAction] = useState<SlotAction | null>(null);
  const search = useEventPlayerSearch(eventId, text);
  const overview = useEventPlayerOverview(eventId, state.playerId);
  const checkIn = usePlayerCheckIn(eventId, state.playerId);
  const data = overview.data;
  const refresh = useRefreshHub(eventId, [...new Set(data?.entries.map((entry) => entry.subEventId) ?? [])]);
  const { call } = useDrawCall(refresh);

  // A link to a player who is not in this event (or cannot load): say so and drop the id from the URL; the console stays open.
  const { error } = overview;
  const { show, pick } = state;
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (!error || handled.current === error) return;
    handled.current = error;
    const notIn = error instanceof ApiError && error.statusCode === 404;
    void message.error(notIn ? 'VĐV này không có đăng ký trong giải' : 'Không tải được thông tin VĐV, thử lại');
    show();
    pick(null);
  }, [error, message, show, pick]);

  const withdrawEntry = async (entry: PlayerEntryRow) => {
    const response = await apiFetch(`/admin/entries/${entry.id}`, { method: 'PATCH', body: { status: 'WITHDRAWN' } });
    message.success(`Đã rút ${entry.displayName}`);
    showWarnings(message, warningsOf(response));
    await refresh();
  };

  const options = search.hits.map((hit) => ({
    value: hit.id,
    label: `${eventPlayerLabel(hit)}${hit.checkedInAt ? ' · Đã có mặt' : ''}`,
  }));
  // The picked player stays selectable (and named) while the search text is empty or has moved on.
  if (data && !options.some((option) => option.value === data.player.id)) options.unshift({ value: data.player.id, label: eventPlayerLabel(data.player) });
  const emptyText = text.trim().length < 2 ? 'Nhập tên để tìm' : search.failed ? 'Không tìm được, thử lại' : 'Không có VĐV nào trong giải khớp tên này';

  return (
    <Drawer open={state.open} onClose={state.close} title="VĐV trong giải" width={DRAWER_WIDTH} styles={{ body: { padding: 0 } }} destroyOnHidden>
      <Flex vertical gap="middle" style={{ padding: token.paddingLG }}>
        <Select
          showSearch
          allowClear
          filterOption={false}
          aria-label="Tìm VĐV trong giải"
          placeholder={state.playerId ? 'Đang tải VĐV…' : 'Gõ tên VĐV (ít nhất 2 ký tự)'}
          value={data?.player.id}
          options={options}
          loading={search.loading || (Boolean(state.playerId) && overview.isLoading)}
          onSearch={setText}
          onChange={(id) => state.pick(id ?? null)}
          onClear={() => setText('')}
          notFoundContent={search.loading ? <Spin size="small" /> : emptyText}
          status={search.failed ? 'error' : undefined}
          autoFocus={!state.playerId}
        />
        {state.playerId && overview.isLoading && <Skeleton active />}
        {data && (
          <>
            <Flex justify="space-between" align="center" gap={token.margin} wrap>
              <Flex vertical>
                <Typography.Title level={4} style={{ margin: 0 }}>
                  {data.player.name}
                </Typography.Title>
                <Typography.Text type="secondary">
                  {[data.player.club ?? 'Chưa có CLB', data.checkIn && checkInText(data.checkIn, timeZone)].filter(Boolean).join(' · ')}
                </Typography.Text>
              </Flex>
              <Flex gap="small" align="center" wrap>
                <PlayerCheckInTag present={Boolean(data.checkIn)} />
                {canCheckIn && (
                  <Button type={data.checkIn ? 'default' : 'primary'} loading={checkIn.busy} onClick={() => void checkIn.run(!data.checkIn)}>
                    {data.checkIn ? 'Bỏ điểm danh' : 'Có mặt'}
                  </Button>
                )}
              </Flex>
            </Flex>
            <PlayerInEventRows
              overview={data}
              timeZone={timeZone}
              canEditEntries={canEditEntries}
              canScore={canCheckIn}
              onWithdrawEntry={withdrawEntry}
              onSlotAction={(slot, entry) => setSlotAction(toActionTarget(slot, entry))}
            />
          </>
        )}
      </Flex>
      <DrawEntryActionModal
        target={slotAction?.target ?? null}
        data={slotAction?.data ?? NO_DRAW}
        initialOperation="withdraw"
        lockOperation
        call={call}
        onClose={() => setSlotAction(null)}
        onDone={refresh}
      />
    </Drawer>
  );
}
