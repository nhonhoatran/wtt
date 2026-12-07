import { useQuery } from '@tanstack/react-query';
import type { SessionPresetView } from '@kamito/shared';
import { apiFetch } from '../../api/http-client';

const PRESET_STALE_MS = 60_000;

/** Sáng / Chiều / Tối with the start times from the event settings; a failed read leaves the screens without presets, never blocks them. */
export function useSessionPresets() {
  return useQuery({
    queryKey: ['admin-session-presets'],
    staleTime: PRESET_STALE_MS,
    queryFn: async () => (await apiFetch<{ data: SessionPresetView[] }>('/admin/session-presets')).data,
  });
}
