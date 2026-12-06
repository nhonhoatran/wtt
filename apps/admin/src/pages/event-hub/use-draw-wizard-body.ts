import { useRef } from 'react';
import type { DrawKind, DrawPreview, DrawPreviewBody, GroupSeedingMode } from './draw-types';
import type { SeedPinColumn } from './draw-seeds-step';
import { toPreviewBody, type DrawParamValues, type DrawPreviewInitial } from './use-draw-preview';
import { useDrawPins, withPins, type PinTarget } from './use-draw-pins';

/** Plain MAIN pins seeds to positions; GROUP only with snake seeding; QUALIFYING and group-fed MAIN never. */
const pinsAllowed = (kind: DrawKind, groupFed: boolean, mode: GroupSeedingMode | null | undefined) =>
  (kind === 'MAIN' && !groupFed) || (kind === 'GROUP' && mode === 'SNAKE');

/**
 * What the wizard sends: the params form (only the group field edited last) plus the seed pins of the seeds step.
 * Every change goes through the preview debounce, so a commit always sends the body the summary was computed from.
 */
export function useDrawWizardBody(params: {
  kind: DrawKind;
  groupFed: boolean;
  initial?: DrawPreviewInitial;
  body: DrawPreviewBody;
  preview: DrawPreview | undefined;
  schedule: (body: DrawPreviewBody) => void;
}) {
  const { kind, groupFed, initial, body, preview, schedule } = params;
  const groupField = useRef<'groupCount' | 'groupSize'>(initial?.groupCount ? 'groupCount' : 'groupSize');
  const { pins, pinOf, setPin } = useDrawPins(initial?.pins);

  const onParamsChange = (values: DrawParamValues, changed: keyof DrawParamValues | undefined) => {
    if (changed === 'groupCount' || changed === 'groupSize') groupField.current = changed;
    schedule(withPins(toPreviewBody(kind, values, groupField.current), pins, pinsAllowed(kind, groupFed, values.groupSeedingMode)));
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
        }
      : null;
  return { groupField, onParamsChange, pinColumn };
}
