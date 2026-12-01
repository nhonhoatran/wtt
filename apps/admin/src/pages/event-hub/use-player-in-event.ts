import { useInvalidate } from '@refinedev/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { SEARCH_DEBOUNCE_MS, useDebouncedValue } from '../../components/use-debounced-value';
import type { MatchStatus } from '../results/match-types';
import type { DrawKind, DrawStatus } from './draw-types';
import { playerOptionLabel, type Gender } from '../../resources/players/player-labels';
import { DRAW_VIEW_KEY, drawsOverviewKey } from './draw-labels';
import { entryCountsKey, type EntryStage, type EntryStatus } from './entry-labels';
import { entriesResource } from './entry-table';
import { eventProgressKey } from './use-event-progress';
import { scheduleKey } from './schedule-types';

export const PLAYER_QUERY_PARAM = 'player';
const MIN_SEARCH_LENGTH = 2;

export interface EventPlayerBrief {
  id: string;
  code: string;
  name: string;
  gender: Gender;
  birthYear: number | null;
  club: string | null;
}

export interface EventPlayerHit extends EventPlayerBrief {
  checkedInAt: string | null;
}

/** The lookup label the rest of the admin shows: CODE – name · club · year. */
export const eventPlayerLabel = (player: EventPlayerBrief): string =>
  playerOptionLabel({ id: player.id, code: player.code, fullName: player.name, gender: player.gender, birthYear: player.birthYear, club: player.club });

export interface PlayerEntryRow {
  id: string;
  subEventId: string;
  subEventCode: string;
  subEventName: string;
  status: EntryStatus;
  stage: EntryStage;
  seed: number | null;
  type: 'PLAYER' | 'PAIR';
  displayName: string;
  players: { id: string; fullName: string; club: string | null }[];
  inPublishedDraw: boolean;
}

export interface PlayerSlotRow {
  kind: 'BRACKET' | 'GROUP';
  entryId: string;
  positionId: string | null;
  groupId: string | null;
  groupCode: string | null;
  drawId: string;
  drawKind: DrawKind;
  drawStatus: DrawStatus;
  drawVersion: number;
  subEventId: string;
}

export interface PlayerOpenMatch {
  id: string;
  eventId: string;
  matchNo: number;
  status: MatchStatus;
  subEventCode: string;
  tableName: string | null;
  scheduledAt: string | null;
  ready: boolean;
  version: number;
}

export interface EventPlayerOverview {
  player: EventPlayerBrief;
  checkIn: { at: string; byName: string | null } | null;
  entries: PlayerEntryRow[];
  slots: PlayerSlotRow[];
  openMatches: PlayerOpenMatch[];
}

export const eventPlayersKey = (eventId: string) => ['admin-event-players', eventId];

/** Console open state: the header action opens it; `?player=<id>` opens it on that player (a QR or link can point straight at one). */
export function usePlayerConsole() {
  const [params, setParams] = useSearchParams();
  const [opened, setOpened] = useState(false);
  const playerId = params.get(PLAYER_QUERY_PARAM);
  const pick = (id: string | null) =>
    setParams(
      (current) => {
        if (id) current.set(PLAYER_QUERY_PARAM, id);
        else current.delete(PLAYER_QUERY_PARAM);
        return current;
      },
      { replace: true },
    );
  return {
    open: opened || playerId !== null,
    playerId,
    show: () => setOpened(true),
    pick,
    close: () => {
      setOpened(false);
      pick(null);
    },
  };
}

export function useEventPlayerSearch(eventId: string, text: string) {
  const q = useDebouncedValue(text.trim(), SEARCH_DEBOUNCE_MS);
  const enabled = q.length >= MIN_SEARCH_LENGTH;
  const query = useQuery({
    queryKey: [...eventPlayersKey(eventId), 'search', q],
    enabled,
    queryFn: async () => (await apiFetch<{ data: EventPlayerHit[] }>(`/admin/events/${eventId}/players?${new URLSearchParams({ q })}`)).data,
  });
  // Waiting = the typed text has not reached the request yet, or the request is running; "no match" is only true once settled.
  const waiting = text.trim().length >= MIN_SEARCH_LENGTH && (q !== text.trim() || query.isFetching);
  return { hits: enabled ? (query.data ?? []) : [], loading: waiting, failed: enabled && query.isError };
}

/** After a console action: the console's own queries plus what the hub's entries, draws, schedule tabs and header counts show. */
export function useRefreshHub(eventId: string, subEventIds: string[]) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidate();
  return () =>
    Promise.all([
      ...[eventPlayersKey(eventId), entryCountsKey(eventId), drawsOverviewKey(eventId), [DRAW_VIEW_KEY], eventProgressKey(eventId), scheduleKey(eventId)].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
      ...subEventIds.map((id) => invalidate({ resource: entriesResource(id), invalidates: ['list'] })),
    ]);
}

export function useEventPlayerOverview(eventId: string, playerId: string | null) {
  return useQuery({
    queryKey: [...eventPlayersKey(eventId), 'overview', playerId],
    enabled: Boolean(playerId),
    retry: false,
    queryFn: async () => (await apiFetch<{ data: EventPlayerOverview }>(`/admin/events/${eventId}/players/${playerId}`)).data,
  });
}

/** "Có mặt" / undo for one player; refreshes the overview and the search list. */
export function usePlayerCheckIn(eventId: string, playerId: string | null) {
  return useApiMutation<boolean, { data: EventPlayerOverview }>({
    call: (present) => apiFetch(`/admin/events/${eventId}/players/${playerId}/check-in`, { method: 'POST', body: { present } }),
    successText: (_, present) => (present ? 'Đã ghi nhận có mặt' : 'Đã bỏ điểm danh'),
    invalidate: [eventPlayersKey(eventId)],
  });
}
