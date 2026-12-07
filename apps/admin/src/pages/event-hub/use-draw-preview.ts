import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../api/http-client';
import { draftSeedFallback, isDraftSizingFallback } from './draw-preview-fallback';
import { drawErrorText, type DroppedPins, type PinEntry } from './draw-pin-rules';
import type { DrawKind, DrawPreview, DrawPreviewBody, GroupSeedingMode } from './draw-types';

/** Wait for the user to stop typing before asking the API to recompute the summary. */
export const DRAW_PREVIEW_DEBOUNCE_MS = 400;

type NumberKey = 'seedCount' | 'qualifierCount' | 'groupCount' | 'groupSize' | 'advancePerGroup' | 'bestPlacedCount';

export type DrawParamValues = Partial<Record<NumberKey, number | null>> & {
  groupSeedingMode?: GroupSeedingMode;
  separateByUnit?: boolean;
  balanceByesByHalf?: boolean;
};

/** What a redraw of a draft starts from (group sizing and switches, MAIN switches, and the pins with their seed count). */
export type DrawPreviewInitial = Pick<
  DrawPreviewBody,
  'advancePerGroup' | 'bestPlacedCount' | 'groupCount' | 'groupSeedingMode' | 'separateByUnit' | 'seedCount' | 'pins' | 'balanceByesByHalf'
>;

const postPreview = async (subEventId: string, body: DrawPreviewBody) =>
  (await apiFetch<{ data: DrawPreview }>(`/admin/sub-events/${subEventId}/draws/preview`, { method: 'POST', body })).data;

/** groupCount and groupSize both derive the other, so only the one the user edited last is sent. Best-placed seats belong to the group draw only. */
export function toPreviewBody(kind: DrawKind, values: DrawParamValues, groupField: 'groupCount' | 'groupSize'): DrawPreviewBody {
  const body: DrawPreviewBody = { kind };
  const keep: NumberKey[] = ['seedCount', 'qualifierCount', 'advancePerGroup', groupField, ...(kind === 'GROUP' ? (['bestPlacedCount'] as const) : [])];
  for (const key of keep) {
    const value = values[key];
    if (typeof value === 'number') body[key] = value;
  }
  if (kind === 'GROUP') {
    if (values.groupSeedingMode) body.groupSeedingMode = values.groupSeedingMode;
    if (typeof values.separateByUnit === 'boolean') body.separateByUnit = values.separateByUnit;
  }
  // MAIN switches are sent only while their field is in the form (the BYE one is absent for a group-fed MAIN).
  if (kind === 'MAIN') {
    if (typeof values.separateByUnit === 'boolean') body.separateByUnit = values.separateByUnit;
    if (typeof values.balanceByesByHalf === 'boolean') body.balanceByesByHalf = values.balanceByesByHalf;
  }
  return body;
}

/**
 * First call sends only `kind` (or the draft's numbers on a redraw) and the API answers with the defaults (from AppSetting draw.*);
 * later calls follow the form after a debounce. `body` is what a commit should send.
 */
export function useDrawPreview(subEventId: string, kind: DrawKind, initial?: DrawPreviewInitial, entryOf?: (id: string) => PinEntry | undefined) {
  // A redraw starts from the draft's own numbers, so an untouched commit reproduces it.
  const [seed, setSeed] = useState<DrawPreviewBody>(() => ({ kind, ...initial }));
  const [body, setBody] = useState<DrawPreviewBody | null>(null);
  const [debouncing, setDebouncing] = useState(false);
  const [resetFromDraft, setResetFromDraft] = useState(false);
  const [pinsDropped, setPinsDropped] = useState<DroppedPins | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The body waiting for the debounce, newer than `body` until the timer fires.
  const pending = useRef<DrawPreviewBody | null>(null);

  const defaults = useQuery({
    queryKey: ['admin-draw-preview', subEventId, kind, 'defaults', seed],
    gcTime: 0,
    retry: false,
    queryFn: () => postPreview(subEventId, seed),
  });
  const live = useQuery({
    queryKey: ['admin-draw-preview', subEventId, kind, body],
    enabled: body !== null,
    gcTime: 0,
    retry: false,
    placeholderData: keepPreviousData,
    queryFn: () => postPreview(subEventId, body!),
  });

  useEffect(() => () => clearTimeout(timer.current), []);
  // The draft's group count no longer fits (group above the cap), or its pins / seed count were refused:
  // reopen without them (once: the retried seed no longer carries them) so the form stays editable.
  useEffect(() => {
    const fallback = draftSeedFallback(seed, defaults.error);
    if (!fallback) return;
    setSeed(fallback);
    if (seed.groupCount !== fallback.groupCount) setResetFromDraft(true);
    if (seed.pins?.length && !fallback.pins) setPinsDropped({ entryIds: seed.pins.map((pin) => pin.entryId), seedCountReset: seed.seedCount != null && fallback.seedCount == null });
  }, [seed, defaults.error]);

  const schedule = (next: DrawPreviewBody) => {
    pending.current = next;
    setDebouncing(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      pending.current = null;
      setBody(next);
      setDebouncing(false);
    }, DRAW_PREVIEW_DEBOUNCE_MS);
  };

  const failure = body !== null ? live.error : defaults.error;
  return {
    defaults: defaults.data,
    preview: live.data ?? defaults.data,
    loading: defaults.isLoading || draftSeedFallback(seed, defaults.error) !== null,
    calculating: debouncing || live.isFetching,
    error: failure && !isDraftSizingFallback(body, seed, failure) ? drawErrorText(failure, 'Không tính được xem trước', (body ?? seed).pins ?? undefined, entryOf) : null,
    body: body ?? seed,
    /** The draft's group count no longer fit, so the form restarted from the default sizing. */
    resetFromDraft,
    /** The draft's pins were refused, so the wizard restarted without them (and without their seed count when it carried one). */
    pinsDropped,
    /** Refusal of the user's own edit (not the first preview), for the wizard's pin safety net. */
    editFailure: body !== null ? live.error : null,
    schedule,
    /** The body scheduled but not sent yet (a newer edit than `body`), or null: a reschedule builds on it so the edit is kept. */
    pendingBody: () => pending.current,
    refetch: () => (body !== null ? live.refetch() : defaults.refetch()),
  };
}
