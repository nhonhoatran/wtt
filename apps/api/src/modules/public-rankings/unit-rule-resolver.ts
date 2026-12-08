import type { Prisma } from '@kamito/db';
import type { UnitRuleOptions } from '@kamito/shared';

/** Rule columns present on both RankingList and RankingSnapshot. */
export const UNIT_RULE_SELECT = {
  unitAggregation: true,
  unitTopN: true,
  unitTableKind: true,
  unitPairCounting: true,
  unitKindFallback: true,
  unitIncludeHidden: true,
} satisfies Prisma.RankingListSelect;

type RuleColumns = Prisma.RankingListGetPayload<{ select: typeof UNIT_RULE_SELECT }>;
type SnapshotRuleColumns = { [K in keyof RuleColumns]: RuleColumns[K] | null };

/**
 * The rule a published table was built with. Frozen on the snapshot; the live list is only the fallback for snapshots
 * built before the rule was stored (aggregation null). A snapshot with the 06a columns but not the phase 08 ones was
 * built with the original behavior, so its options are the defaults.
 */
export function resolveUnitRule(snapshot: SnapshotRuleColumns | undefined, list: RuleColumns): UnitRuleOptions {
  if (!snapshot?.unitAggregation) return toRule(list);
  return toRule({
    unitAggregation: snapshot.unitAggregation,
    unitTopN: snapshot.unitTopN,
    unitTableKind: snapshot.unitTableKind,
    unitPairCounting: snapshot.unitPairCounting ?? 'PER_PLAYER',
    unitKindFallback: snapshot.unitKindFallback ?? false,
    unitIncludeHidden: snapshot.unitIncludeHidden ?? true,
  });
}

function toRule(c: RuleColumns): UnitRuleOptions {
  return {
    aggregation: c.unitAggregation,
    topN: c.unitAggregation === 'TOP_N' ? c.unitTopN : null,
    kind: c.unitTableKind,
    pairCounting: c.unitPairCounting,
    kindFallback: c.unitKindFallback,
    includeHidden: c.unitIncludeHidden,
  };
}
