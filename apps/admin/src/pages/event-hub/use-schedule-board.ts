import { useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { matchesKey } from '../results/match-types';
import { scheduleKey, sessionsKey, type ScheduleMatch, type ScheduleResponse } from './schedule-types';

interface SlotWrite {
  match: ScheduleMatch;
  body: Record<string, unknown>;
  doneText: string;
}

export interface SlotTarget {
  sessionId: string;
  tableId: string;
  order: number;
  /** Match currently in the slot, null when empty. */
  occupant: ScheduleMatch | null;
}

/**
 * Local UI state: `picked` (the operator's selection) and `busy`. Server-derived: the grid rows, slot versions and
 * conflicts, which the session grid refreshes every 15 s and then reconciles into `picked` (see schedule-pick.ts).
 * Selection plus the one PATCH call behind click-click, drag and "Bỏ xếp"; reloads the grid and panel after every outcome. */
export function useScheduleBoard(eventId: string) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<ScheduleMatch | null>(null);

  useEffect(() => {
    if (!picked) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setPicked(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picked]);

  const reload = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: scheduleKey(eventId) }),
        queryClient.invalidateQueries({ queryKey: sessionsKey(eventId) }),
        queryClient.invalidateQueries({ queryKey: matchesKey(eventId) }),
      ]),
    [queryClient, eventId],
  );

  // Re-login, error toast, success text and warnings come from useApiMutation. A success reloads through its
  // invalidation keys; a failure reloads below, because stale-version, occupied-slot and retry errors mean the screen is out of date.
  const [reloading, setReloading] = useState(false);
  const { run, busy: writing } = useApiMutation<SlotWrite, ScheduleResponse>({
    call: async ({ match, body }) => {
      try {
        const res = await apiFetch<ScheduleResponse>(`/admin/matches/${match.id}/schedule`, { method: 'PATCH', body: { ...body, expectedScheduleVersion: match.scheduleVersion } });
        // Shown with the success toast, before the refetch.
        const conflictCount = res.data.conflicts?.length ?? 0;
        if (conflictCount > 0) void message.warning(`Trận #${match.matchNo} đang trùng lịch (${conflictCount} cảnh báo)`);
        return res;
      } catch (error) {
        // Anything that is not an API answer keeps this screen's own wording.
        throw error instanceof ApiError ? error : new ApiError(0, 'SCHEDULE_FAILED', 'Không xếp lịch được');
      }
    },
    successText: (_, { doneText }) => doneText,
    invalidate: [scheduleKey(eventId), sessionsKey(eventId), matchesKey(eventId)],
  });

  const busy = writing || reloading;

  const send = useCallback(
    async (match: ScheduleMatch, body: Record<string, unknown>, doneText: string) => {
      const result = await run({ match, body, doneText });
      setPicked(null);
      if (result === null) {
        setReloading(true);
        try {
          await reload();
        } finally {
          setReloading(false);
        }
      }
    },
    [run, reload],
  );

  const moveTo = useCallback(
    (match: ScheduleMatch, target: SlotTarget) => {
      if (busy || match.status !== 'SCHEDULED') return;
      if (target.occupant?.id === match.id) return;
      // The API refuses a slotless match onto an occupied slot (SCHEDULE_SLOT_OCCUPIED); do not even ask.
      if (target.occupant && !match.tableId) return;
      const swap = target.occupant !== null;
      void send(
        match,
        { sessionId: target.sessionId, tableId: target.tableId, orderInSession: target.order, expectedOccupantId: target.occupant?.id ?? null },
        swap ? `Đã đổi chỗ trận #${match.matchNo} với trận #${target.occupant!.matchNo}` : `Đã xếp trận #${match.matchNo} vào bàn`,
      );
    },
    [busy, send],
  );

  const unschedule = useCallback((match: ScheduleMatch) => void send(match, { sessionId: null }, `Đã bỏ xếp trận #${match.matchNo}`), [send]);

  return { picked, setPicked, busy, moveTo, unschedule, reload };
}
