import { useState } from 'react';
import { ApiError } from '../../api/http-client';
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
  return { pins, pinOf, setPin };
}

/** The body with the pins in it, or without the key at all when nothing is pinned or the draw takes no pins. */
export function withPins(body: DrawPreviewBody, pins: SeedPin[], pinnable: boolean): DrawPreviewBody {
  const rest = { ...body };
  delete rest.pins;
  return pinnable && pins.length > 0 ? { ...rest, pins } : rest;
}

/** A refused pin list names each bad pin ("pins.<i>"); the messages follow the API's sentence, numbered by pin order. */
export function drawErrorText(failure: unknown, fallback: string): string {
  if (!(failure instanceof ApiError)) return fallback;
  const pinFields = Object.entries(failure.errors ?? {}).filter(([key]) => key.startsWith('pins.'));
  if (pinFields.length === 0) return failure.message;
  return [failure.message, ...pinFields.map(([key, text]) => `Ghim thứ ${Number(key.slice(5)) + 1}: ${text}.`)].join(' ');
}
