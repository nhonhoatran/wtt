import '@ant-design/v5-patch-for-react-19';
import { Refine } from '@refinedev/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { StepUpProvider } from '../../src/components/step-up-modal';
import { AutoScheduleButton } from '../../src/pages/event-hub/auto-schedule-button';
import { accessControlProvider } from '../../src/providers/access-control-provider';
import { dataProvider } from '../../src/providers/data-provider';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

// The same providers the apply call needs in the app: Refine (sign-out handling) and the step-up prompt.
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <App>
        <Refine dataProvider={dataProvider} accessControlProvider={accessControlProvider} options={{ disableTelemetry: true }}>
          <StepUpProvider><AutoScheduleButton eventId="fixture-event" sessionId="session-am" /></StepUpProvider>
        </Refine>
      </App>
    </BrowserRouter>
  </QueryClientProvider>,
);
