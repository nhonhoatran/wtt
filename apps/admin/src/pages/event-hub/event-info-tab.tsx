import { App, Button, Flex, Form, theme } from 'antd';
import { useState } from 'react';
import { ApiError, apiFetch } from '../../api/http-client';
import { showWarnings, warningsOf } from '../../api/write-warnings';
import { EventFormSections } from '../../resources/events/event-form-sections';
import { toEventFormValues, toEventPayload, type EventFormValues } from '../../resources/events/event-form-values';
import { toFieldErrors, toQuestionDrafts } from '../../resources/events/registration-question-drafts';
import { EVENT_FORM_MAX_WIDTH, LIVE_SCORING_LOCKED_CODE } from '../../resources/events/event-labels';
import { EventIntroSection } from '../../resources/events/event-intro-section';
import type { HubTabContext } from './hub-tab-context';

export function EventInfoTab({ event, canUpdate, onChanged }: HubTabContext) {
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const [form] = Form.useForm<EventFormValues>();
  const [saving, setSaving] = useState(false);

  const save = async (values: EventFormValues) => {
    setSaving(true);
    try {
      const response = await apiFetch(`/admin/events/${event.id}`, { method: 'PATCH', body: toEventPayload(values, toQuestionDrafts(event.registrationQuestions)) });
      await onChanged();
      message.success('Đã lưu thông tin giải');
      showWarnings(message, warningsOf(response));
    } catch (error) {
      if (error instanceof ApiError && error.code === LIVE_SCORING_LOCKED_CODE) {
        form.setFields([{ name: 'liveScoringMode', errors: [error.message] }]);
      } else if (error instanceof ApiError && error.errors) {
        form.setFields(toFieldErrors(error.errors).map(({ name, errors }) => ({ name: name as keyof EventFormValues, errors })));
      } else {
        message.error(error instanceof Error ? error.message : 'Không lưu được');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Form
      key={event.updatedAt}
      form={form}
      layout="vertical"
      disabled={!canUpdate}
      initialValues={toEventFormValues(event)}
      onFinish={save}
      style={{ maxWidth: EVENT_FORM_MAX_WIDTH }}
    >
      <Flex vertical gap={token.margin}>
        <EventFormSections form={form} event={event} />
        <EventIntroSection />
        {canUpdate && (
          <div>
            <Button type="primary" htmlType="submit" loading={saving}>
              Lưu thay đổi
            </Button>
          </div>
        )}
      </Flex>
    </Form>
  );
}
