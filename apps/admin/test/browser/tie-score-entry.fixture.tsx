import '@ant-design/v5-patch-for-react-19';
import { Refine, type DataProvider } from '@refinedev/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { createRoot } from 'react-dom/client';
import type { EntryBrief, GroupsData } from '../../src/pages/event-hub/draw-types';
import { GroupTablesView } from '../../src/pages/event-hub/group-tables-view';

// A published team group as the admin groups payload carries it (standings rows hold rubbersFor/rubbersAgainst).
const query = new URLSearchParams(location.search);
const dataProvider = { getList: async () => ({ data: [], total: 0 }) } as unknown as DataProvider;
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const noop = async () => undefined;
const kind = query.get('kind') === 'SINGLES' ? 'SINGLES' : 'TEAM';
const names = ['CLB Hà Nội', 'CLB Sài Gòn', 'CLB Đà Nẵng'];
const entry = (n: number): EntryBrief => ({ id: `e${n}`, seed: null, status: 'CONFIRMED', stage: 'MAIN', type: kind === 'TEAM' ? 'TEAM' : 'PLAYER', displayName: names[n]!, players: [] });
const standing = (n: number, rank: number, rubbersFor: number, rubbersAgainst: number) => ({
  id: `st${n}`, entryId: `e${n}`, played: 2, won: 2 - rank + 1, lost: rank - 1, matchPoints: 2 * (3 - rank), gamesFor: 20, gamesAgainst: 12, pointsFor: 300, pointsAgainst: 250,
  rubbersFor, rubbersAgainst, rank, qualified: rank === 1, needsManualTiebreak: false, manualRank: null,
});
const data = {
  id: 'd1', subEventId: 's1', kind: 'GROUP', status: 'PUBLISHED', locked: false, version: 1, size: null, seedCount: 0, qualifierCount: null, groupCount: 1, advancePerGroup: 1, bestPlacedCount: null, publishedAt: null,
  groups: [{ id: 'gA', code: 'A', order: 0, version: 1, members: [0, 1, 2].map((n, slot) => ({ entryId: `e${n}`, slot, entry: entry(n) })), standings: [standing(0, 1, 6, 2), standing(1, 2, 4, 4), standing(2, 3, 2, 6)], matches: [] }],
  bestPlaced: null,
} as unknown as GroupsData;

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <Refine dataProvider={dataProvider} options={{ disableTelemetry: true }}>
      <App>
        <GroupTablesView data={data} kind={kind} canUpdate={false} call={(action) => action()} report={noop} onChanged={noop} onWithdraw={noop} />
      </App>
    </Refine>
  </QueryClientProvider>,
);
