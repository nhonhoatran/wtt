import { PAYMENT_DEADLINE_HOURS } from '@kamito/shared';
import { useForm } from '@refinedev/antd';
import { Create } from '../../components/crud-page';
import { useQuery } from '@tanstack/react-query';
import { App, Form, Skeleton } from 'antd';
import { useNavigate } from 'react-router';
import { apiFetch } from '../../api/http-client';
import { showWarnings, warningsOf } from '../../api/write-warnings';
import { toEventPayload, type EventFormValues } from './event-form-values';
import { EventFormSections } from './event-form-sections';
import { toFieldErrors } from './registration-question-drafts';
import { EVENT_FORM_MAX_WIDTH, type EventRecord } from './event-labels';
import { LoadError } from '../../components/load-error';

interface EventDefaults {
  timezone: string;
  defaultDurationDays: number;
  lastEventTypeId: string | null;
}

export function EventCreate() {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const defaults = useQuery({
    queryKey: ['event-defaults'],
    queryFn: async () => (await apiFetch<{ data: EventDefaults }>('/admin/events/defaults')).data,
    gcTime: 0,
  });
  const { formProps, form, saveButtonProps } = useForm<EventRecord, never, EventFormValues>({
    resource: 'events',
    action: 'create',
    redirect: false,
    // The default mapping files errors under their raw keys; the ones for the questions list are put on the questions field.
    onMutationError: (error) => {
      const { errors } = error as { errors?: Record<string, string> };
      if (errors) form.setFields(toFieldErrors(errors).filter(({ name }) => name === 'registrationQuestions').map(({ name, errors: messages }) => ({ name: name as keyof EventFormValues, errors: messages })));
    },
    onMutationSuccess: (result) => {
      showWarnings(message, warningsOf(result));
      navigate(`/events/${result.data.id}/sub-events`);
    },
  });

  if (defaults.isLoading) return <Skeleton active />;
  if (defaults.isError || !defaults.data) {
    return <LoadError title="Không tải được dữ liệu mặc định" onRetry={() => defaults.refetch()} />;
  }

  return (
    <Create title="Thêm giải" saveButtonProps={{ ...saveButtonProps, children: 'Lưu nháp' }}>
      <Form
        {...formProps}
        layout="vertical"
        initialValues={{
          timezone: defaults.data.timezone,
          eventTypeId: defaults.data.lastEventTypeId ?? undefined,
          isFeatured: false,
          showTicket: false,
          liveScoringMode: 'GAME',
          paymentDeadlineHours: PAYMENT_DEADLINE_HOURS.default,
        }}
        onFinish={(values) => formProps.onFinish?.(toEventPayload(values) as unknown as EventFormValues)}
        style={{ maxWidth: EVENT_FORM_MAX_WIDTH }}
      >
        <EventFormSections form={form} defaultDurationDays={defaults.data.defaultDurationDays} />
      </Form>
    </Create>
  );
}
