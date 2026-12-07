import '@ant-design/v5-patch-for-react-19';
import { Refine, type DataProvider } from '@refinedev/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { createRoot } from 'react-dom/client';
import { StepUpProvider } from '../../src/components/step-up-modal';
import type { EntryRecord, EntrySubEvent } from '../../src/pages/event-hub/entry-labels';
import { DrawWizard } from '../../src/pages/event-hub/draw-wizard';
import type { DrawPreviewInitial } from '../../src/pages/event-hub/use-draw-preview';

// One page, one wizard per `?case=`: `main` (knockout only), `qual` (knockout after a qualifying round), `fed` (main draw fed by the groups) or `group`. The specs mock the API routes.
const query = new URLSearchParams(location.search);
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const noop = async () => undefined;

// The seeds step lists confirmed entries: seeds 1–4, then two unseeded players.
const names = ['An', 'Bình', 'Cường', 'Dũng', 'Em', 'Giang'];
const entries: EntryRecord[] = names.map((name, index) => ({
  id: `e${index + 1}`, subEventId: 's1', status: 'CONFIRMED', stage: 'MAIN', quotaType: 'NORMAL', seed: index < 4 ? index + 1 : null,
  notes: null, eligibilityOverrideReason: null, rankingAtEntry: null, pointsAtEntry: null, createdAt: '2026-12-01T00:00:00.000Z',
  competitor: { id: `c${index + 1}`, type: 'PLAYER', displayName: name, players: [] }, unit: null, team: null,
} as unknown as EntryRecord));
const dataProvider = { getList: async () => ({ data: entries, total: entries.length }) } as unknown as DataProvider;

const kind = query.get('case') === 'group' ? 'GROUP' : 'MAIN';
const knockoutOnly = query.get('case') === 'main' || query.get('case') === 'qual';
const subEvent = {
  id: 's1', code: 'MS', name: 'Đơn nam', format: knockoutOnly ? 'KNOCKOUT' : 'GROUP_KNOCKOUT', hasQualifying: query.get('case') === 'qual', hasThirdPlaceMatch: false, maxEntries: null, entryFeeVnd: 0,
  matchFormatId: 'mf', groupScoringRuleId: 'gr', rankingListId: null,
  discipline: { id: 'd', code: 'MS', name: 'Đơn nam', competitorKind: 'SINGLES', genderRule: 'MEN' }, category: null,
  matchFormat: { id: 'mf', name: 'BO3', bestOf: 3, pointsPerGame: 21, winBy: 2 }, groupScoringRule: null, rankingList: null,
} as unknown as EntrySubEvent;

// `?draft=1`: redrawing a draft that had both switches on and seed 3 (Cường) pinned; the panel passes the pinned entries along.
const initial: DrawPreviewInitial | undefined = query.get('draft')
  ? kind === 'MAIN'
    ? { separateByUnit: true, balanceByesByHalf: true, seedCount: 4, pins: [{ entryId: 'e3', position: 8 }] }
    : { advancePerGroup: 2, bestPlacedCount: 0, groupCount: 2, groupSeedingMode: 'SNAKE', separateByUnit: false, seedCount: 4, pins: [{ entryId: 'e3', group: 'B' }] }
  : undefined;
const pinEntries = initial ? [{ id: 'e3', seed: 3, name: 'Cường' }] : undefined;

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <Refine dataProvider={dataProvider} options={{ disableTelemetry: true }}>
      <App>
        {/* The seed cells of the seeds step need the step-up provider, as in the app shell. */}
        <StepUpProvider>
          <DrawWizard subEvent={subEvent} kind={kind} initial={initial} pinEntries={pinEntries} open onClose={noop} onDrawn={noop} />
        </StepUpProvider>
      </App>
    </Refine>
  </QueryClientProvider>,
);
