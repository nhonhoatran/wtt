import '@ant-design/v5-patch-for-react-19';
import { Refine } from '@refinedev/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App, Button, Form, Input } from 'antd';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { ApiError, apiFetch } from '../../src/api/http-client';
import { OnlineRequestsCard } from '../../src/pages/dashboard/online-requests-card';
import { StepUpProvider } from '../../src/components/step-up-modal';
import { OnlineRegistrationsTab } from '../../src/pages/event-hub/online-registrations-tab';
import { accessControlProvider } from '../../src/providers/access-control-provider';
import { dataProvider } from '../../src/providers/data-provider';
import { toEventPayload, type EventFormValues } from '../../src/resources/events/event-form-values';
import type { EventRecord } from '../../src/resources/events/event-labels';
import { RegistrationWindowField } from '../../src/resources/events/event-registration-window-field';

// The same save path as the event info tab: payload from the form values, field errors back into the form.
function WindowForm() {
  const [form] = Form.useForm<EventFormValues>();
  const save = async (values: EventFormValues) => {
    try {
      await apiFetch('/admin/events/fixture-event', { method: 'PATCH', body: toEventPayload(values) });
    } catch (error) {
      if (error instanceof ApiError && error.errors) form.setFields(Object.entries(error.errors).map(([name, text]) => ({ name: name as keyof EventFormValues, errors: [text] })));
    }
  };
  return (
    <Form form={form} layout="vertical" initialValues={{ name: 'Fixture', timezone: 'Asia/Ho_Chi_Minh', paymentDeadlineHours: 48 }} onFinish={save}>
      <Form.Item name="timezone" label="Múi giờ"><Input /></Form.Item>
      <RegistrationWindowField />
      <Button type="primary" htmlType="submit">Lưu</Button>
    </Form>
  );
}

const event = {
  id: 'fixture-event', name: 'Giải fixture', timezone: 'Asia/Ho_Chi_Minh', updatedAt: '2026-11-29T00:00:00Z',
  registrationWindow: { opensDate: '2026-12-01', opensTime: '08:00', closesDate: '2026-12-05', closesTime: '17:30', opensAt: '2026-12-01T01:00:00Z', closesAt: '2026-12-05T10:30:00Z' },
} as unknown as EventRecord;

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const scene = new URLSearchParams(location.search).get('scene');

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <App>
        <Refine dataProvider={dataProvider} accessControlProvider={accessControlProvider} options={{ disableTelemetry: true }}>
          <StepUpProvider>
          {scene === 'card' && <OnlineRequestsCard />}
          {scene === 'form' && <WindowForm />}
          {scene === 'tab' && <OnlineRegistrationsTab event={event} canUpdate canCreate canDelete={false} onChanged={async () => undefined} />}
          </StepUpProvider>
        </Refine>
      </App>
    </BrowserRouter>
  </QueryClientProvider>,
);
