import '@ant-design/v5-patch-for-react-19';
import { Refine, useCan } from '@refinedev/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { StepUpProvider } from '../../src/components/step-up-modal';
import { EntriesTab } from '../../src/pages/event-hub/entries-tab';
import { accessControlProvider } from '../../src/providers/access-control-provider';
import { dataProvider } from '../../src/providers/data-provider';
import type { EventRecord } from '../../src/resources/events/event-labels';

// Real "Danh sách đăng ký" tab of a singles sub-event over mocked HTTP.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const event = { id: 'e1', name: 'Giải QA' } as unknown as EventRecord;

function EntriesCase() {
  const canUpdate = useCan({ resource: 'tournaments', action: 'update' }).data?.can ?? false;
  const canCreate = useCan({ resource: 'tournaments', action: 'create' }).data?.can ?? false;
  return <EntriesTab event={event} canUpdate={canUpdate} canCreate={canCreate} canDelete={false} onChanged={async () => undefined} />;
}

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <App>
        <Refine dataProvider={dataProvider} accessControlProvider={accessControlProvider} options={{ disableTelemetry: true }}>
          <StepUpProvider>
            <EntriesCase />
          </StepUpProvider>
        </Refine>
      </App>
    </BrowserRouter>
  </QueryClientProvider>,
);
