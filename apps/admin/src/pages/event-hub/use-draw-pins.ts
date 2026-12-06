import { useRef, useState } from 'react';
import type { PinEntry } from './draw-pin-rules';
import type { DrawPreviewBody, SeedPin } from './draw-types';

/** Where a pin puts its seed: a bracket position (MAIN) or a group (GROUP with SNAKE). */
export type PinTarget = { position: number } | { group: string };

/** Pins are request data of the draw (not saved per row like seeds); a redraw starts from the draft's pins. */
export function useDrawPins(initial?: SeedPin[] | null) {
  const [pins, setPins] = useState<SeedPin[]>(() => initial ?? []);
  const pinOf = (entryId: string) => pins.find((pin) => pin.entryId === entryId);
  /** Replaces the pin of one entry (null removes it) and returns the new list, for the preview body built right away. */
  const setPin = (entryId: string, target: PinTarget | null): SeedPin[] => {
    const next: SeedPin[] = pins.filter((pin) => pin.entryId !== entryId);
    if (target) next.push({ entryId, ...target });
    setPins(next);
    return next;
  };
  return { pins, pinOf, setPin, replacePins: setPins };
}

/**
 * Seed and name of each entry the wizard has seen (the draft's pinned entries, then the rows of the seeds step):
 * enough to drop pins that stop fitting and to name a refused pin. Kept in a ref, it never re-renders the wizard.
 */
export function usePinEntries(initial?: PinEntry[]) {
  const known = useRef<Map<string, PinEntry> | null>(null);
  known.current ??= new Map((initial ?? []).map((entry) => [entry.id, entry]));
  const map = known.current;
  return {
    entryOf: (id: string) => map.get(id),
    note: (entries: PinEntry[]) => entries.forEach((entry) => map.set(entry.id, entry)),
  };
}

export type PinEntries = ReturnType<typeof usePinEntries>;

/** The body with the pins in it, or without the key at all when nothing is pinned or the draw takes no pins. */
export function withPins(body: DrawPreviewBody, pins: SeedPin[], pinnable: boolean): DrawPreviewBody {
  const rest = { ...body };
  delete rest.pins;
  return pinnable && pins.length > 0 ? { ...rest, pins } : rest;
}
