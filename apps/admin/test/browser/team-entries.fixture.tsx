import '@ant-design/v5-patch-for-react-19';
import { Refine, useCan } from '@refinedev/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { StepUpProvider } from '../../src/components/step-up-modal';
import { BulkSubEventModal } from '../../src/pages/event-hub/bulk-sub-event-modal';
import { EntriesTab } from '../../src/pages/event-hub/entries-tab';
import type { EntrySubEvent } from '../../src/pages/event-hub/entry-labels';
import { SubEventEditModal } from '../../src/pages/event-hub/sub-event-edit-modal';
import { accessControlProvider } from '../../src/providers/access-control-provider';
import { dataProvider } from '../../src/providers/data-provider';
import type { EventRecord } from '../../src/resources/events/event-labels';

// Real hub components over mocked HTTP: `?case=entries` is the "Danh sách đăng ký" tab, `?case=modal` the sub-event edit dialog,
// `?case=bulk` the bulk sub-event dialog.
const query = new URLSearchParams(location.search);
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const event = { id: 'e1', name: 'Giải đồng đội' } as unknown as EventRecord;

const teamSubEvent = {
  id: 's1', code: 'MT', name: 'Đồng đội nam', format: 'KNOCKOUT', hasQualifying: false, hasThirdPlaceMatch: false, maxEntries: null, entryFeeVnd: 0,
  matchFormatId: 'mf', groupScoringRuleId: null, rankingListId: null, teamFormat: 'FIVE_SINGLES',
  discipline: { id: 'd', code: 'MT', name: 'Đồng đội nam', competitorKind: 'TEAM', genderRule: 'MEN' }, category: null,
  matchFormat: { id: 'mf', name: 'BO5', bestOf: 5, pointsPerGame: 11, winBy: 2 }, groupScoringRule: null, rankingList: null,
} as unknown as EntrySubEvent;

/** Same permission checks as the hub page. */
function EntriesCase() {
  const canUpdate = useCan({ resource: 'tournaments', action: 'update' }).data?.can ?? false;
  const canCreate = useCan({ resource: 'tournaments', action: 'create' }).data?.can ?? false;
  return <EntriesTab event={event} canUpdate={canUpdate} canCreate={canCreate} canDelete={false} onChanged={async () => undefined} />;
}

const noop = async () => undefined;

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <App>
        <Refine dataProvider={dataProvider} accessControlProvider={accessControlProvider} options={{ disableTelemetry: true }}>
          <StepUpProvider>
          {query.get('case') === 'modal' && <SubEventEditModal eventId="e1" subEvent={teamSubEvent} draws={[]} onClose={noop} onSaved={noop} />}
          {query.get('case') === 'bulk' && <BulkSubEventModal eventId="e1" open onClose={noop} onCreated={noop} />}
          {query.get('case') === 'entries' && <EntriesCase />}
          </StepUpProvider>
        </Refine>
      </App>
    </BrowserRouter>
  </QueryClientProvider>,
);
