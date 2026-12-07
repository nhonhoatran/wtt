import { PAYMENT_DEADLINE_HOURS, type LiveScoringMode } from '@kamito/shared';
import dayjs, { type Dayjs } from 'dayjs';
import { DATE_ONLY_FORMAT, toWindowBody, toWindowFormValues, WINDOW_CLOSES_ERROR_SLOT, type EventRecord, type RegistrationWindowFormValues } from './event-labels';
import { questionsChanged, toQuestionDrafts, toQuestionsBody, type RegistrationQuestionDraft } from './registration-question-drafts';

export interface EventFormValues extends RegistrationWindowFormValues {
  name: string;
  slug?: string;
  eventTypeId?: string;
  startDate?: Dayjs;
  endDate?: Dayjs;
  timezone?: string;
  venueId?: string | null;
  city?: string | null;
  isFeatured?: boolean;
  ticketUrl?: string | null;
  showTicket?: boolean;
  bannerMediaId?: string | null;
  nameEn?: string | null;
  shortName?: string | null;
  presentedBy?: string | null;
  chiefRefereeName?: string | null;
  summary?: string | null;
  summaryEn?: string | null;
  infoBody?: string | null;
  infoBodyEn?: string | null;
  showInfoTab?: boolean;
  liveScoringMode?: LiveScoringMode;
  registrationQuestions?: RegistrationQuestionDraft[];
}

const blankToNull = (value: string | null | undefined) => value?.trim() || null;

/**
 * Form -> request body. Cleared inputs become null so the API clears the stored value. `loadedQuestions` is the list the form opened with:
 * questions travel only when they differ from it (and, for a new event, when there are any), so a plain save never overwrites them.
 */
export function toEventPayload(values: EventFormValues, loadedQuestions?: readonly RegistrationQuestionDraft[]): Record<string, unknown> {
  // Window pickers are form-only; the API takes one `registrationWindow` object.
  const { startDate, endDate, registrationWindowEnabled, opensDate, opensTime, closesDate, closesTime, registrationQuestions, ...rest } = values;
  const payload: Record<string, unknown> = {
    ...rest,
    startDate: startDate?.format(DATE_ONLY_FORMAT),
    endDate: endDate?.format(DATE_ONLY_FORMAT),
    venueId: values.venueId ?? null,
    bannerMediaId: values.bannerMediaId ?? null,
    ticketUrl: blankToNull(values.ticketUrl),
    // Cleared means "leave unchanged": the API rejects null and defaults a new event to 48.
    paymentDeadlineHours: values.paymentDeadlineHours ?? undefined,
    registrationWindow: toWindowBody({ registrationWindowEnabled, opensDate, opensTime, closesDate, closesTime }),
    ...(questionsChanged(registrationQuestions, loadedQuestions) && registrationQuestions ? { registrationQuestions: toQuestionsBody(registrationQuestions) } : {}),
  };
  for (const key of ['city', 'nameEn', 'shortName', 'presentedBy', 'chiefRefereeName', 'summary', 'summaryEn'] as const) {
    if (key in values) payload[key] = blankToNull(values[key]);
  }
  if ('infoBody' in values) payload.infoBody = values.infoBody || null;
  if ('infoBodyEn' in values) payload.infoBodyEn = values.infoBodyEn || null;
  delete payload[WINDOW_CLOSES_ERROR_SLOT];
  return payload;
}

export function toEventFormValues(event: EventRecord): EventFormValues {
  return {
    name: event.name,
    slug: event.slug,
    eventTypeId: event.eventTypeId,
    startDate: dayjs(event.startDate),
    endDate: dayjs(event.endDate),
    timezone: event.timezone,
    venueId: event.venueId,
    city: event.city,
    isFeatured: event.isFeatured,
    ticketUrl: event.ticketUrl,
    showTicket: event.showTicket,
    bannerMediaId: event.bannerMediaId,
    nameEn: event.nameEn,
    shortName: event.shortName,
    presentedBy: event.presentedBy,
    chiefRefereeName: event.chiefRefereeName,
    summary: event.summary,
    summaryEn: event.summaryEn,
    infoBody: event.infoBody,
    infoBodyEn: event.infoBodyEn,
    showInfoTab: event.showInfoTab,
    liveScoringMode: event.liveScoringMode ?? 'GAME',
    paymentDeadlineHours: event.paymentDeadlineHours ?? PAYMENT_DEADLINE_HOURS.default,
    registrationQuestions: toQuestionDrafts(event.registrationQuestions),
    ...toWindowFormValues(event.registrationWindow),
  };
}
