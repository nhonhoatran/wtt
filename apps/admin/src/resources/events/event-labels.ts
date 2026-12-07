import type { AdminRegistrationWindowView, EventLifecycle, LiveScoringMode, RegistrationWindowInput } from '@kamito/shared';
import dayjs, { type Dayjs } from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';

// antd extends this too; repeated here so the pure helpers below also run under node --test.
dayjs.extend(customParseFormat);

/** Options of "Cập nhật tỷ số trực tiếp" (Event.liveScoringMode); GAME is what every event did before. */
export const LIVE_SCORING_OPTIONS: { value: LiveScoringMode; label: string }[] = [
  { value: 'GAME', label: 'Theo ván (BĐH/trọng tài nhập tỷ số ván)' },
  { value: 'POINT', label: 'Bấm từng điểm (trọng tài dùng điện thoại)' },
];
export const LIVE_SCORING_HELP = 'Bấm từng điểm: trọng tài bấm +1 cho mỗi pha bóng; BĐH vẫn sửa được tỷ số bất cứ lúc nào.';
export const LIVE_SCORING_LOCKED_CODE = 'LIVE_SCORING_MODE_LOCKED';

export interface EventRecord {
  id: string;
  slug: string;
  name: string;
  nameEn: string | null;
  shortName: string | null;
  eventTypeId: string;
  venueId: string | null;
  city: string | null;
  startDate: string;
  endDate: string;
  timezone: string;
  publishStatus: 'DRAFT' | 'PUBLISHED';
  isCancelled: boolean;
  isFeatured: boolean;
  ticketUrl: string | null;
  showTicket: boolean;
  presentedBy: string | null;
  chiefRefereeName: string | null;
  bannerMediaId: string | null;
  summary: string | null;
  summaryEn: string | null;
  infoBody: string | null;
  infoBodyEn: string | null;
  showInfoTab: boolean;
  /** GAME = scores are entered per finished game (default); POINT = the umpire taps every point. Older payloads omit it. */
  liveScoringMode?: LiveScoringMode;
  /** Wall clock in `timezone` plus the ISO instants; null while online registration has no window. */
  registrationWindow?: AdminRegistrationWindowView | null;
  /** Hours an unpaid registration may wait before the automatic cancel. */
  paymentDeadlineHours?: number;
  /** Stored JSON of the organizer's questions; read through toQuestionDrafts. */
  registrationQuestions?: unknown;
  updatedAt: string;
  lifecycle: EventLifecycle;
  eventType: { id: string; name: string; colorHex: string | null; tier: { colorHex: string } };
  venue: { id: string; name: string; city: string | null } | null;
  bannerMedia: { id: string; publicKey: string | null } | null;
  _count: { subEvents: number };
  /** CONFIRMED entries across all contents; only the list endpoint sends it. */
  entryCount?: number;
}

export type LifecycleCounts = Record<EventLifecycle | 'ALL', number>;

export const EVENT_FORM_MAX_WIDTH = 720;
/** Years offered by the list filter on each side of the current year. */
export const FILTER_YEARS_BACK = 5;
export const FILTER_YEARS_AHEAD = 1;
export const DATE_ONLY_FORMAT = 'YYYY-MM-DD';
export const DISPLAY_DATE_FORMAT = 'DD/MM/YYYY';
export const TIME_FORMAT = 'HH:mm';

export const LIFECYCLE_ALL_LABEL = 'Tất cả';
export const PUBLISH_LABELS = { DRAFT: 'Bản nháp', PUBLISHED: 'Đã công bố' } as const;
export const PUBLISH_OPTIONS = Object.entries(PUBLISH_LABELS).map(([value, label]) => ({ value, label }));

export const LIFECYCLE_COLORS: Record<EventLifecycle, string | undefined> = {
  UPCOMING: 'blue',
  ONGOING: 'green',
  COMPLETED: undefined,
  CANCELLED: 'red',
};

export function yearOptions(now: Date = new Date()): { value: string; label: string }[] {
  const current = now.getFullYear();
  const years: number[] = [];
  for (let year = current + FILTER_YEARS_AHEAD; year >= current - FILTER_YEARS_BACK; year -= 1) years.push(year);
  return years.map((year) => ({ value: String(year), label: String(year) }));
}

export const formatDateRange = (event: Pick<EventRecord, 'startDate' | 'endDate'>) =>
  `${dayjs(event.startDate).format(DISPLAY_DATE_FORMAT)} – ${dayjs(event.endDate).format(DISPLAY_DATE_FORMAT)}`;

export const eventTypeColor = (event: Pick<EventRecord, 'eventType'>) => event.eventType.colorHex ?? event.eventType.tier.colorHex;

/** Form side of the online registration window: pickers hold wall-clock values of the event timezone, never converted. */
export interface RegistrationWindowFormValues {
  registrationWindowEnabled?: boolean;
  paymentDeadlineHours?: number | null;
  opensDate?: Dayjs | null;
  opensTime?: Dayjs | null;
  closesDate?: Dayjs | null;
  closesTime?: Dayjs | null;
}

export const WINDOW_ORDER_MESSAGE = 'Giờ đóng phải sau giờ mở';
/** The API reports window problems under these keys; the form registers a hidden field for each so the error has a place to show. */
export const WINDOW_ERROR_SLOT = 'registrationWindow';
export const WINDOW_CLOSES_ERROR_SLOT = 'registrationWindow.closesTime';

const wallClock = (date: Dayjs, time: Dayjs) => `${date.format(DATE_ONLY_FORMAT)}T${time.format(TIME_FORMAT)}`;

/** Request body of `registrationWindow`: the four strings as typed, or null (toggle off) to clear the window. */
export function toWindowBody(values: RegistrationWindowFormValues): RegistrationWindowInput {
  const { registrationWindowEnabled, opensDate, opensTime, closesDate, closesTime } = values;
  // The form requires all four while the toggle is on, so an incomplete set only means "no window".
  if (!registrationWindowEnabled || !opensDate || !opensTime || !closesDate || !closesTime) return null;
  return {
    opensDate: opensDate.format(DATE_ONLY_FORMAT),
    opensTime: opensTime.format(TIME_FORMAT),
    closesDate: closesDate.format(DATE_ONLY_FORMAT),
    closesTime: closesTime.format(TIME_FORMAT),
  };
}

/** Event view -> form values; the wall-clock parts are already in the event timezone. */
export function toWindowFormValues(
  view: Pick<AdminRegistrationWindowView, 'opensDate' | 'opensTime' | 'closesDate' | 'closesTime'> | null | undefined,
): RegistrationWindowFormValues {
  if (!view) return { registrationWindowEnabled: false };
  return {
    registrationWindowEnabled: true,
    opensDate: dayjs(view.opensDate),
    opensTime: dayjs(view.opensTime, TIME_FORMAT),
    closesDate: dayjs(view.closesDate),
    closesTime: dayjs(view.closesTime, TIME_FORMAT),
  };
}

/** Same rule as the API: closing must be after opening (both wall clock in the same zone). Null while a part is empty. */
export function windowOrderError(values: RegistrationWindowFormValues): string | null {
  const { opensDate, opensTime, closesDate, closesTime } = values;
  if (!opensDate || !opensTime || !closesDate || !closesTime) return null;
  return wallClock(opensDate, opensTime) < wallClock(closesDate, closesTime) ? null : WINDOW_ORDER_MESSAGE;
}
