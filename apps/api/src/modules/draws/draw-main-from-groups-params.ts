import { previewDraw } from '@kamito/competition-engine';
import type { DrawKind } from '@kamito/db';
import type { DrawParamsBody } from './draw-dtos.js';
import { conflict, runEngine } from './draw-errors.js';
import { assertThirdPlaceFits } from './draw-format-rules.js';
import type { EffectiveParams, ResolvedDraw } from './draw-params.service.js';

/**
 * MAIN of a GROUP_KNOCKOUT sub-event: size comes from groups x advancePerGroup + best-placed slots (all stored on the
 * GROUP draw); entries come from the group places, so there is nothing to select.
 */
export function resolveMainFromGroups(
  subEvent: { id: string; eventId: string; hasThirdPlaceMatch: boolean },
  groupCodes: string[],
  advance: number,
  bestPlacedCount: number,
  defaults: ResolvedDraw['defaults'],
  own: { id: string; status: string; version: number } | null,
): ResolvedDraw {
  const entryCount = groupCodes.length * advance + bestPlacedCount;
  const preview = runEngine(() => previewDraw({ kind: 'MAIN', entryCount, seedCount: groupCodes.length, qualifierCount: 0 }));
  if (subEvent.hasThirdPlaceMatch) assertThirdPlaceFits(preview.size, preview.byeCount);
  const params: EffectiveParams = {
    kind: 'MAIN',
    entryCount,
    seedCount: groupCodes.length,
    qualifierCount: 0,
    groupCount: groupCodes.length,
    groupSize: null,
    advancePerGroup: advance,
    bestPlacedCount,
    thirdPlaceMatch: subEvent.hasThirdPlaceMatch,
    groupSeedingMode: null,
    separateByUnit: false,
    groupCodes,
  };
  return { subEvent, entries: [], preview, params, defaults, existing: own && { id: own.id, status: own.status, version: own.version } };
}

/** MAIN and QUALIFYING must agree on k: whichever draw exists first fixes it. */
export function resolveQualifierCount(
  kind: DrawKind,
  hasQualifying: boolean,
  body: DrawParamsBody,
  draws: { kind: DrawKind; qualifierCount: number | null }[],
  defaultCount: number,
): number {
  if (kind === 'GROUP') return 0;
  const qualifying = draws.find((d) => d.kind === 'QUALIFYING');
  const main = draws.find((d) => d.kind === 'MAIN');
  if (kind === 'MAIN') {
    if (!hasQualifying) return 0;
    return qualifying ? (qualifying.qualifierCount ?? 0) : (body.qualifierCount ?? 0);
  }
  const wanted = body.qualifierCount ?? main?.qualifierCount ?? defaultCount;
  if (main && (main.qualifierCount ?? 0) !== wanted) {
    throw conflict(
      'QUALIFIER_COUNT_MISMATCH',
      `Nhánh chính đã bốc với ${main.qualifierCount ?? 0} suất vòng loại. Bốc lại nhánh chính trước hoặc dùng cùng số suất`,
    );
  }
  return wanted;
}
