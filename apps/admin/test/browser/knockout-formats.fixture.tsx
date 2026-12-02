import '@ant-design/v5-patch-for-react-19';
import { Refine, type DataProvider } from '@refinedev/core';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { App } from 'antd';
import { createRoot } from 'react-dom/client';
import { apiFetch } from '../../src/api/http-client';
import { drawsOverviewKey } from '../../src/pages/event-hub/draw-labels';
import type { DrawRef } from '../../src/pages/event-hub/draw-types';
import { AdminBracketView } from '../../src/pages/event-hub/admin-bracket-view';
import { DrawWizard } from '../../src/pages/event-hub/draw-wizard';
import type { BestPlacedRow } from '../../src/pages/event-hub/best-placed-types';
import type { BracketData, DrawMatch, DrawRound, EntryBrief, GroupRecord, GroupsData } from '../../src/pages/event-hub/draw-types';
import type { EntrySubEvent } from '../../src/pages/event-hub/entry-labels';
import { GroupTablesView } from '../../src/pages/event-hub/group-tables-view';
import { SubEventEditModal } from '../../src/pages/event-hub/sub-event-edit-modal';

// One page, one component per `?case=`: the specs mock the API routes and read what each screen shows.
const query = new URLSearchParams(location.search);
const dataProvider = { getList: async () => ({ data: [], total: 0 }) } as unknown as DataProvider;
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const noop = async () => undefined;

const entry = (id: string, name: string): EntryBrief => ({ id, seed: null, status: 'CONFIRMED', stage: 'MAIN', type: 'SINGLES', displayName: name, players: [] });
const subEvent = {
  id: 's1', code: 'MS', name: 'Đơn nam', format: 'GROUP_KNOCKOUT', hasQualifying: false, hasThirdPlaceMatch: query.get('third') !== '0', maxEntries: null, entryFeeVnd: 0,
  matchFormatId: 'mf', groupScoringRuleId: 'gr', rankingListId: null,
  discipline: { id: 'd', code: 'MS', name: 'Đơn nam', competitorKind: 'SINGLES', genderRule: 'MEN' }, category: null,
  matchFormat: { id: 'mf', name: 'BO3', bestOf: 3, pointsPerGame: 21, winBy: 2 }, groupScoringRule: null, rankingList: null,
} as unknown as EntrySubEvent;

const draw = { id: 'd1', subEventId: 's1', kind: 'GROUP', status: 'PUBLISHED', locked: false, version: 1, size: null, seedCount: 0, qualifierCount: null, groupCount: 2, advancePerGroup: 2, bestPlacedCount: 1, publishedAt: null } as const;
const names = ['An', 'Bình', 'Cường', 'Dũng', 'Em', 'Giang', 'Hà'];
const standing = (entryId: string, rank: number) => ({ entryId, played: 2, won: 2 - rank + 1, lost: rank - 1, matchPoints: 4, gamesFor: 4, gamesAgainst: 2, rank, qualified: false, needsManualTiebreak: false, manualRank: null });
const group = (code: string, order: number, ids: number[]): GroupRecord => ({
  id: `g${code}`, code, order, version: 1,
  members: ids.map((n, slot) => ({ entryId: `e${n}`, slot, entry: entry(`e${n}`, names[n]!) })),
  standings: ids.map((n, index) => standing(`e${n}`, index + 1)), matches: [],
});
const bestRow = (rank: number, groupCode: string, n: number, extra: Partial<BestPlacedRow> = {}): BestPlacedRow => ({
  rank, group: groupCode, entryId: `e${n}`, played: 2, won: 1, lost: 1, matchPoints: 2, gamesFor: 3, gamesAgainst: 3, pointsFor: 40, pointsAgainst: 40, qualified: false, byLot: false, ...extra,
});
const groupsData = (final: boolean, uneven: boolean): GroupsData => ({
  ...draw,
  groups: [group('A', 0, [0, 1, 2]), group('B', 1, uneven ? [3, 4, 5, 6] : [3, 4, 5])],
  bestPlaced: { place: 3, slots: 1, final, rows: final ? [bestRow(1, 'A', 2, { qualified: true, byLot: true }), bestRow(2, 'B', 5, { byLot: true })] : [] },
});

const round = (id: string, number: number, code: string): DrawRound => ({
  id, section: 'MAIN', scopeKey: 'MAIN', number, code, matchFormatId: null, matchFormat: { id: 'mf', name: 'BO3', bestOf: 3, pointsPerGame: 21, winBy: 2 }, matchFormatSource: 'SUB_EVENT',
});
const match = (matchNo: number, roundId: string, roundNumber: number, roundCode: string, side1Source: DrawMatch['side1Source'], side2Source: DrawMatch['side2Source']): DrawMatch => ({
  id: `m${matchNo}`, matchNo, roundId, scopeKey: 'MAIN', roundNumber, roundCode, section: 'MAIN', groupId: null, orderInRound: 1, side1: null, side2: null,
  side1Source, side2Source, status: 'SCHEDULED', resultType: null, isVoided: false,
});
const position = (n: number) => ({ id: `p${n}`, section: 'MAIN', position: n + 1, source: 'ENTRY' as const, sourceRef: null, entry: entry(`e${n}`, names[n]!) });
const bracket: BracketData = {
  ...draw, kind: 'MAIN', status: 'DRAFT', size: 4, advancePerGroup: null, bestPlacedCount: null,
  positions: [0, 1, 2, 3].map(position),
  rounds: [round('r1', 1, 'SF'), round('r2', 2, 'F'), round('r3', 3, '3P')],
  matches: [
    { ...match(1, 'r1', 1, 'SF', null, null), side1: entry('e0', 'An'), side2: entry('e1', 'Bình') },
    { ...match(2, 'r1', 1, 'SF', null, null), orderInRound: 2, side1: entry('e2', 'Cường'), side2: entry('e3', 'Dũng') },
    match(3, 'r3', 3, '3P', { type: 'LOSER_OF', matchNo: 1 }, { type: 'LOSER_OF', matchNo: 2 }),
    match(4, 'r2', 2, 'F', { type: 'WINNER_OF', matchNo: 1 }, { type: 'WINNER_OF', matchNo: 2 }),
  ],
};

/** Stands in for the page: it keeps the draws overview query active, so the modal's invalidation has something to reload. */
function ModalCase({ draws }: { draws: DrawRef[] }) {
  useQuery({ queryKey: drawsOverviewKey('e1'), queryFn: () => apiFetch('/admin/events/e1/draws') });
  return <SubEventEditModal eventId="e1" subEvent={subEvent} draws={draws} onClose={noop} onSaved={noop} />;
}

const view = (kind: string | null) => {
  if (kind === 'wizard') {
    const initial = query.get('draft') ? { advancePerGroup: 3, bestPlacedCount: 2, groupCount: 4 } : undefined;
    return <DrawWizard subEvent={subEvent} kind="GROUP" initial={initial} open onClose={noop} onDrawn={noop} />;
  }
  if (kind === 'modal') {
    const draws = query.get('draws');
    const refs = draws === 'main' ? [{ id: 'd2', kind: 'MAIN' as const, status: 'DRAFT' as const, locked: false, version: 1 }] : draws === 'group' ? [{ id: 'd1', kind: 'GROUP' as const, status: 'PUBLISHED' as const, locked: false, version: 1 }] : [];
    return <ModalCase draws={refs} />;
  }
  if (kind === 'groups') return <GroupTablesView data={groupsData(query.get('final') === '1', query.get('uneven') === '1')} canUpdate={false} call={(action) => action()} report={noop} onChanged={noop} onWithdraw={noop} />;
  return <AdminBracketView data={bracket} canUpdate={false} onSwap={noop} onEntryAction={noop} call={(action) => action()} report={noop} onChanged={noop} />;
};

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <Refine dataProvider={dataProvider} options={{ disableTelemetry: true }}>
      <App>{view(query.get('case'))}</App>
    </Refine>
  </QueryClientProvider>,
);
