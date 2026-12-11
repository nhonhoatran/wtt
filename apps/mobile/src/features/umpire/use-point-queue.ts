import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { AdminLiveState } from '@kamito/shared';
import { SITE_URL } from '../../lib/api';
import { PointQueue } from './queue/controller';
import { useStaffSession } from './session';

export function usePointQueue(id: string) {
  const { controller, mode, session } = useStaffSession();
  const token = session?.token ?? '';
  const userId = session?.user.id ?? '';
  const queue = useMemo(() => new PointQueue({
    scope: { origin: SITE_URL ?? '', userId, matchId: id }, storage: AsyncStorage, newKey: randomUUID,
    isCurrent: () => controller.isCurrent(token),
    transport: {
      read: async (signal) => (await controller.request<{ data: AdminLiveState }>(`/umpire/matches/${id}/live`,
        { signal, background: true })).data,
      send: async (items, signal) => (await controller.request<{ data: AdminLiveState }>(`/umpire/matches/${id}/points`,
        { method: 'POST', body: { items }, signal })).data,
    },
  }), [id, userId, token, controller]);
  const state = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  useFocusEffect(useCallback(() => {
    if (mode === 'ready') void queue.start();
    return () => queue.stop();
  }, [queue, mode]));
  return { queue, state };
}
