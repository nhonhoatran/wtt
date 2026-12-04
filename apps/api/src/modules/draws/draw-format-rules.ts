import { DrawParamsError, MAX_GROUP_SIZE, MIN_GROUP_SIZE, resolveGroupCount } from '@kamito/competition-engine';
import { invalid } from './draw-errors.js';

/** Group-stage format checks, run before the engine so the wizard shows Vietnamese text. */
export function assertGroupFormat(input: {
  entryCount: number;
  groupCount?: number;
  groupSize?: number;
  advancePerGroup: number;
  bestPlacedCount: number;
}): void {
  const { entryCount, advancePerGroup, bestPlacedCount } = input;
  const groups = resolveGroupCount(entryCount, input.groupCount, input.groupSize);
  if (groups < 1) return; // the engine owns the "no groups" message
  if (Math.ceil(entryCount / groups) > MAX_GROUP_SIZE) {
    throw invalid('GROUP_TOO_LARGE', `Mỗi bảng tối đa ${MAX_GROUP_SIZE} VĐV. Tăng số bảng hoặc giảm số VĐV mỗi bảng.`);
  }
  const smallest = Math.floor(entryCount / groups);
  // Groups below the minimum size keep the engine's own NOT_ENOUGH_ENTRIES refusal.
  if (smallest < MIN_GROUP_SIZE) return;
  if (advancePerGroup >= smallest) {
    throw invalid('ADVANCE_TOO_LARGE', 'Số người đi tiếp mỗi bảng phải ít hơn số VĐV của bảng nhỏ nhất.');
  }
  if (bestPlacedCount >= groups) {
    const label = advancePerGroup === 1 ? 'nhì bảng' : `hạng ${advancePerGroup + 1}`;
    throw invalid('BEST_PLACED_TOO_MANY', `Số suất ${label} tốt nhất phải ít hơn số bảng.`);
  }
}

/** The 3P match needs two real semifinals: a bracket of 4 with a BYE has none, and below 4 there is no semifinal. */
export function assertThirdPlaceFits(size: number | null, byeCount: number): void {
  if (size === null || size < 4 || (size === 4 && byeCount > 0)) {
    throw invalid(
      'THIRD_PLACE_TOO_SMALL',
      'Nhánh cần đủ 4 VĐV ở bán kết mới có trận tranh hạng Ba. Tắt “Có trận tranh hạng Ba” trong cài đặt nội dung.',
    );
  }
}

/** Placement can fail for shapes the counts alone allow; the engine message is English, so show a Vietnamese one. */
export function placementFailureToHttp(error: unknown): unknown {
  if (!(error instanceof DrawParamsError) || error.code !== 'CANNOT_PLACE') return error;
  const groups = error.details.groups ?? [];
  const named = groups.slice(0, 4).join(', ');
  const where = named ? ` (bảng ${named})` : '';
  return invalid(
    'CANNOT_PLACE_GROUPS',
    `Không xếp được các bảng vào nhánh với thể thức này${where}. Hãy bốc thăm lại.`,
    groups.length > 0 ? { groups } : {},
  );
}

/** The setting is only a starting value: it never exceeds what the smallest group allows (explicit values are not clamped). */
export function clampDefaultAdvance(setting: number, input: { entryCount: number; groupCount?: number; groupSize?: number }): number {
  const groups = resolveGroupCount(input.entryCount, input.groupCount, input.groupSize);
  if (groups < 1) return setting;
  const smallest = Math.floor(input.entryCount / groups);
  return smallest < MIN_GROUP_SIZE ? setting : Math.max(1, Math.min(setting, smallest - 1));
}
