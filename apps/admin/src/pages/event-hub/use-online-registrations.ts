import type { PartnerDecisionBody } from '@kamito/shared';
import { useQuery } from '@tanstack/react-query';
import { App } from 'antd';
import { useState } from 'react';
import { ApiError, apiFetch } from '../../api/http-client';
import { showWarnings, warningsOf } from '../../api/write-warnings';
import { registrationCountsKey, type RegistrationCount } from './online-registration-labels';

export const REGISTRATIONS_RESOURCE = 'registrations';

export type RegistrationDecision = 'approve' | 'reject';

export interface RegistrationDecisionBody {
  note?: string;
  overrideReason?: string;
  /** Only for a registration with a typed doubles partner: link a profile or create one. */
  partner?: PartnerDecisionBody;
}

export interface DecisionFeedback {
  /** One line per refusal reason (the API's issues) or the single error text. */
  messages: string[];
  /** ENTRY_INELIGIBLE where every issue may be overridden with a reason. */
  overridable: boolean;
  /** Issues shown as a list under the note; any other failure is a banner. */
  ineligible: boolean;
}

/** Pending requests per content of the event; the pills show them. */
export function useRegistrationCounts(eventId: string) {
  return useQuery({
    queryKey: registrationCountsKey(eventId),
    queryFn: async () => (await apiFetch<{ data: RegistrationCount[] }>(`/admin/events/${eventId}/registration-counts`)).data,
  });
}

const FAILURE_TEXT: Record<RegistrationDecision, string> = { approve: 'Không duyệt được, thử lại', reject: 'Không từ chối được, thử lại' };
const SUCCESS_TEXT: Record<RegistrationDecision, string> = { approve: 'Đã duyệt đăng ký', reject: 'Đã từ chối đăng ký' };

/** POST approve/reject; a refusal stays as feedback in the modal so the operator can fix it or override it with a reason. */
export function useRegistrationDecision(registrationId: string, decision: RegistrationDecision, onDone: () => Promise<unknown>, onRefused?: () => Promise<unknown>, onFieldErrors?: (errors: Record<string, string>) => void) {
  const { message } = App.useApp();
  const [feedback, setFeedback] = useState<DecisionFeedback | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (body: RegistrationDecisionBody): Promise<boolean> => {
    setSaving(true);
    try {
      const res = await apiFetch<{ data: unknown; warnings?: string[] }>(`/admin/registrations/${registrationId}/${decision}`, { method: 'POST', body });
      setFeedback(null);
      message.success(SUCCESS_TEXT[decision]);
      showWarnings(message, warningsOf(res));
      await onDone();
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.code === 'ENTRY_INELIGIBLE' && error.issues?.length) {
        setFeedback({ messages: error.issues.map((issue) => issue.message), overridable: error.issues.every((issue) => issue.overridable), ineligible: true });
      } else {
        setFeedback({ messages: [error instanceof ApiError ? error.message : FAILURE_TEXT[decision]], overridable: false, ineligible: false });
        if (error instanceof ApiError && error.errors) onFieldErrors?.(error.errors);
        // A 409 means the row on screen is stale (paid, undone or decided elsewhere): refresh it behind the open modal.
        if (error instanceof ApiError && error.statusCode === 409) await onRefused?.().catch(() => undefined);
      }
      return false;
    } finally {
      setSaving(false);
    }
  };

  return { submit, feedback, saving };
}
