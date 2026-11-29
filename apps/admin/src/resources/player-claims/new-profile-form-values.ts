import type { AdminClaimReview, NewProfileCreatePlayerBody } from '@kamito/shared';
import dayjs, { type Dayjs } from 'dayjs';

export interface NewProfileFormValues {
  fullName: string;
  gender?: 'MALE' | 'FEMALE';
  birthDate?: Dayjs;
  club: string;
  note: string;
}

const DATE_ONLY = 'YYYY-MM-DD';

/** Prefills the review form from what the visitor declared. */
export function formValuesFromProposed(proposed: AdminClaimReview['proposed']): NewProfileFormValues {
  return {
    fullName: proposed.fullName,
    gender: proposed.gender ?? undefined,
    birthDate: proposed.birthDate ? dayjs(proposed.birthDate, DATE_ONLY) : undefined,
    club: proposed.club ?? '',
    note: '',
  };
}

/** Body of `create-player`: trimmed, blank club becomes null, date as YYYY-MM-DD, empty note omitted. */
export function createPlayerBody(values: NewProfileFormValues): NewProfileCreatePlayerBody {
  if (!values.gender || !values.birthDate) throw new Error('Thiếu giới tính hoặc ngày sinh');
  const note = values.note.trim();
  return {
    fullName: values.fullName.trim(),
    gender: values.gender,
    birthDate: values.birthDate.format(DATE_ONLY),
    club: values.club.trim() || null,
    ...(note ? { note } : {}),
  };
}
