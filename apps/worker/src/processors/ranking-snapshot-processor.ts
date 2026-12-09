import { advisoryLock, findDirtySubEventIds } from '@kamito/db';
import { buildEloSnapshotRows, buildSnapshotRows, buildUnitSnapshotRows, type SnapshotRowDraft, type UnitSnapshotRowDraft } from '@kamito/ranking-engine';
import { loadPreviousRanks, loadSnapshotLedger } from '../ranking/load-snapshot-ledger.js';
import { loadEloMatches } from '../ranking/load-elo-matches.js';
import { loadUnitContributions } from '../ranking/load-unit-contributions.js';
import { ISO_DATE_PATTERN } from '../ranking/ranking-dates.js';
import { RANKING_TX_MAX_WAIT_MS, RANKING_TX_TIMEOUT_MS, type RankingDeps } from '../ranking/ranking-deps.js';
import { replaceDraftSnapshot } from '../ranking/write-snapshot-rows.js';
import { recomputeSubEvent } from './ranking-recompute-processor.js';

/** Thrown when sub-events of the list are still dirty after the recompute pass; the job retries. */
export class SnapshotBlockedError extends Error {
  constructor(
    readonly listId: string,
    readonly subEventIds: string[],
  ) {
    super(`ranking list ${listId}: ${subEventIds.length} sub-event(s) not recomputed: ${subEventIds.join(', ')}`);
    this.name = 'SnapshotBlockedError';
  }
}

export type SnapshotOutcome =
  | { outcome: 'built'; snapshotId: string; rows: number; unitRows: number; unitUnattributed: number; method: 'PLACEMENT' | 'ELO' }
  | { outcome: 'missing' };

/** Builds (or replaces) the DRAFT snapshot of a list for `asOf`, recomputing dirty sub-events first. */
export async function buildSnapshot(deps: RankingDeps, input: { listId: string; asOf: string }): Promise<SnapshotOutcome> {
  const { listId, asOf } = input;
  if (!ISO_DATE_PATTERN.test(asOf)) throw new RangeError(`invalid asOf date: ${asOf}`);
  const list = await deps.prisma.rankingList.findUnique({
    where: { id: listId },
    select: { id: true, method: true, eloK: true, eloInitialRating: true, unitTableEnabled: true, unitAggregation: true, unitTopN: true, unitTableKind: true, unitPairCounting: true, unitKindFallback: true, unitIncludeHidden: true },
  });
  if (!list) return { outcome: 'missing' };

  for (const subEventId of await findDirtySubEventIds(deps.prisma, listId)) await recomputeSubEvent(deps, subEventId);
  const stillDirty = await findDirtySubEventIds(deps.prisma, listId);
  if (stillDirty.length) throw new SnapshotBlockedError(listId, stillDirty);

  if (list.method === 'ELO') return buildEloSnapshot(deps, { listId, asOf, k: list.eloK, initialRating: list.eloInitialRating });

  const [ledger, previousRanks, unitInput] = await Promise.all([
    loadSnapshotLedger(deps.prisma, listId, asOf),
    loadPreviousRanks(deps.prisma, listId, 'PLACEMENT'),
    list.unitTableEnabled ? loadUnitContributions(deps.prisma, listId, asOf, { allStints: list.unitKindFallback }) : null,
  ]);
  const rows = buildSnapshotRows({ ledger: ledger.rows, asOf, playerNames: ledger.playerNames, previousRanks });
  const rule = {
    aggregation: list.unitAggregation,
    topN: list.unitTopN,
    kind: list.unitTableKind,
    pairCounting: list.unitPairCounting,
    kindFallback: list.unitKindFallback,
    includeHidden: list.unitIncludeHidden,
  };
  let unitRows: UnitSnapshotRowDraft[] = [];
  let unitUnattributed = 0;
  if (unitInput) {
    const built = buildUnitSnapshotRows({
      ...unitInput,
      asOf,
      playerNames: ledger.playerNames,
      rule,
    });
    unitRows = built.rows;
    unitUnattributed = built.unattributed;
  }

  const snapshotId = await deps.prisma.$transaction(
    async (tx) => {
      await advisoryLock(tx, `ranking-snapshot:${listId}:${asOf}`);
      return replaceDraftSnapshot(tx, { listId, asOf, rows, unitRows, unitRule: unitInput ? rule : null, batchSize: deps.snapshotBatchSize });
    },
    { timeout: RANKING_TX_TIMEOUT_MS, maxWait: RANKING_TX_MAX_WAIT_MS },
  );
  return { outcome: 'built', snapshotId, rows: rows.length, unitRows: unitRows.length, unitUnattributed, method: 'PLACEMENT' };
}

/** ELO list (09b): rows come from replayed matches; no unit table (E7). Dirty recompute above still runs, it is harmless. */
async function buildEloSnapshot(
  deps: RankingDeps,
  input: { listId: string; asOf: string; k: number; initialRating: number },
): Promise<SnapshotOutcome> {
  const { listId, asOf, k, initialRating } = input;
  const [source, previousRanks] = await Promise.all([loadEloMatches(deps.prisma, listId, asOf), loadPreviousRanks(deps.prisma, listId, 'ELO')]);
  const rows: SnapshotRowDraft[] = buildEloSnapshotRows({ ...source, params: { k, initialRating }, previousRanks });
  const snapshotId = await deps.prisma.$transaction(
    async (tx) => {
      await advisoryLock(tx, `ranking-snapshot:${listId}:${asOf}`);
      return replaceDraftSnapshot(tx, { listId, asOf, rows, method: { kind: 'ELO', k, initialRating }, batchSize: deps.snapshotBatchSize });
    },
    { timeout: RANKING_TX_TIMEOUT_MS, maxWait: RANKING_TX_MAX_WAIT_MS },
  );
  return { outcome: 'built', snapshotId, rows: rows.length, unitRows: 0, unitUnattributed: 0, method: 'ELO' };
}
