import { resolveGroupCount } from '@kamito/competition-engine';
import { useEffect, useRef } from 'react';
import { keepFittingPins, type PinLimits } from './draw-pin-rules';
import type { DrawKind, DrawPreview, DrawPreviewBody, GroupSeedingMode } from './draw-types';
import type { SeedPinColumn } from './draw-seeds-step';
import { toPreviewBody, type DrawParamValues, type DrawPreviewInitial } from './use-draw-preview';
import { useDrawPins, withPins, type PinEntries, type PinTarget } from './use-draw-pins';

/** Plain MAIN pins seeds to positions; GROUP only with snake seeding; QUALIFYING and group-fed MAIN never. */
const pinsAllowed = (kind: DrawKind, groupFed: boolean, mode: GroupSeedingMode | null | undefined) =>
  (kind === 'MAIN' && !groupFed) || (kind === 'GROUP' && mode === 'SNAKE');

/** What a body will be checked against: its seed count, and for GROUP the group count it sends or derives from the group size. */
function limitsOf(kind: DrawKind, body: DrawPreviewBody, preview: DrawPreview | undefined): PinLimits {
  if (kind !== 'GROUP') return { seedCount: body.seedCount ?? preview?.seedCount };
  const derived = body.groupSize != null && preview ? resolveGroupCount(preview.params.entryCount, undefined, body.groupSize) : preview?.groupCount;
  return { groupCount: body.groupCount ?? derived };
}

/**
 * What the wizard sends: the params form (only the group field edited last) plus the seed pins of the seeds step.
 * Every change goes through the preview debounce, so a commit always sends the body the summary was computed from.
 * A params change drops the pins it no longer fits (seed above the seed count, group beyond the group count).
 */
export function useDrawWizardBody(params: {
  kind: DrawKind;
  groupFed: boolean;
  initial?: DrawPreviewInitial;
  body: DrawPreviewBody;
  preview: DrawPreview | undefined;
  schedule: (body: DrawPreviewBody) => void;
  pinEntries: PinEntries;
  /** The draft's pins were refused on opening: start with none. */
  pinsDropped: boolean;
}) {
  const { kind, groupFed, initial, body, preview, schedule, pinEntries, pinsDropped } = params;
  const groupField = useRef<'groupCount' | 'groupSize'>(initial?.groupCount ? 'groupCount' : 'groupSize');
  const { pins, pinOf, setPin, replacePins } = useDrawPins(initial?.pins);

  useEffect(() => {
    if (pinsDropped) replacePins([]);
  }, [pinsDropped, replacePins]);

  const onParamsChange = (values: DrawParamValues, changed: keyof DrawParamValues | undefined) => {
    if (changed === 'groupCount' || changed === 'groupSize') groupField.current = changed;
    const next = toPreviewBody(kind, values, groupField.current);
    const kept = keepFittingPins(pins, limitsOf(kind, next, preview), pinEntries.entryOf);
    if (kept.length !== pins.length) replacePins(kept);
    schedule(withPins(next, kept, pinsAllowed(kind, groupFed, values.groupSeedingMode)));
  };

  const onPin = (entryId: string, target: PinTarget | null) => {
    const next = setPin(entryId, target);
    schedule(withPins(body, next, pinsAllowed(kind, groupFed, body.groupSeedingMode ?? preview?.params.groupSeedingMode)));
  };

  const mode = preview?.params.groupSeedingMode;
  const groupCount = preview?.groupCount ?? 0;
  const pinColumn: SeedPinColumn | null =
    preview && pinsAllowed(kind, groupFed, mode)
      ? {
          mode: kind === 'GROUP' ? 'group' : 'position',
          seedCount: preview.seedCount,
          size: preview.size,
          groupCodes: Array.from({ length: groupCount }, (_, i) => String.fromCharCode(65 + i)),
          pinOf,
          onPin,
          note: pinEntries.note,
        }
      : null;
  return { groupField, onParamsChange, pinColumn };
}
