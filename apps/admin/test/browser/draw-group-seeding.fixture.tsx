import '@ant-design/v5-patch-for-react-19';
import { Refine, type DataProvider } from '@refinedev/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { createRoot } from 'react-dom/client';
import type { EntryBrief, GroupRecord, GroupsData } from '../../src/pages/event-hub/draw-types';
import type { EntrySubEvent } from '../../src/pages/event-hub/entry-labels';
import { DrawWizard } from '../../src/pages/event-hub/draw-wizard';
import { GroupTablesView } from '../../src/pages/event-hub/group-tables-view';

// One page, one component per `?case=`: the specs mock the API routes and read what each screen shows.
const query = new URLSearchParams(location.search);
const dataProvider = { getList: async () => ({ data: [], total: 0 }) } as unknown as DataProvider;
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const noop = async () => undefined;

const subEvent = {
  id: 's1', code: 'MS', name: 'Đơn nam', format: 'GROUP_KNOCKOUT', hasQualifying: false, hasThirdPlaceMatch: false, maxEntries: null, entryFeeVnd: 0,
  matchFormatId: 'mf', groupScoringRuleId: 'gr', rankingListId: null,
  discipline: { id: 'd', code: 'MS', name: 'Đơn nam', competitorKind: 'SINGLES', genderRule: 'MEN' }, category: null,
  matchFormat: { id: 'mf', name: 'BO3', bestOf: 3, pointsPerGame: 21, winBy: 2 }, groupScoringRule: null, rankingList: null,
} as unknown as EntrySubEvent;

const unit = (id: string, name: string) => ({ id, code: id.toUpperCase(), name });
const entry = (id: string, name: string, club: string | null, withUnit: ReturnType<typeof unit> | null): EntryBrief => ({
  id, seed: null, status: 'CONFIRMED', stage: 'MAIN', type: 'SINGLES', displayName: name,
  players: [{ id: `${id}-p`, fullName: name, club }], ...(withUnit && { unit: withUnit }),
});
const standing = (entryId: string, rank: number) => ({ entryId, played: 0, won: 0, lost: 0, matchPoints: 0, gamesFor: 0, gamesAgainst: 0, rank, qualified: false, needsManualTiebreak: false, manualRank: null });
const group = (code: string, order: number, entries: EntryBrief[]): GroupRecord => ({
  id: `g${code}`, code, order, version: 1,
  members: entries.map((e, slot) => ({ entryId: e.id, slot: slot + 1, entry: e })),
  standings: entries.map((e, index) => standing(e.id, index + 1)), matches: [],
});

const hanoi = unit('hn', 'Hà Nội');
const army = unit('qd', 'Quân đội');
// By unit: An and Bình share Hà Nội although their clubs differ. By club: Cường and Dũng have no unit and the same club.
const groupsData = (): GroupsData => ({
  id: 'd1', subEventId: 's1', kind: 'GROUP', status: 'DRAFT', locked: false, version: 1, size: null, seedCount: 0, qualifierCount: null, groupCount: 2,
  advancePerGroup: 2, bestPlacedCount: 0, groupSeedingMode: 'SNAKE', separateByUnit: true, publishedAt: null,
  groups: [
    group('A', 0, [entry('e1', 'An', 'CLB X', hanoi), entry('e2', 'Bình', 'CLB Y', hanoi), entry('e3', 'Chi', 'CLB Z', army)]),
    group('B', 1, [entry('e4', 'Cường', 'Sao Vàng', null), entry('e5', 'Dũng', 'sao vang', null), entry('e6', 'Em', 'CLB W', army)]),
  ],
  bestPlaced: null,
});

const view = (kind: string | null) => {
  if (kind === 'wizard') {
    const initial = query.get('draft') ? { advancePerGroup: 2, bestPlacedCount: 0, groupCount: 2, groupSeedingMode: 'SNAKE' as const, separateByUnit: true } : undefined;
    return <DrawWizard subEvent={subEvent} kind="GROUP" initial={initial} open onClose={noop} onDrawn={noop} />;
  }
  return <GroupTablesView data={groupsData()} kind="SINGLES" canUpdate={false} call={(action) => action()} report={noop} onChanged={noop} onWithdraw={noop} />;
};

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <Refine dataProvider={dataProvider} options={{ disableTelemetry: true }}>
      <App>{view(query.get('case'))}</App>
    </Refine>
  </QueryClientProvider>,
);
