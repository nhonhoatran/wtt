'use server';

import { PUBLIC_ACCOUNT_ROUTES } from '@kamito/shared';
import { getDictionary } from '../../i18n/get-dictionary';
import { runAuthAction } from '../public-auth/auth-action-runner';
import { formText, readLocale, type FormSchema } from '../public-auth/auth-form-fields';
import type { MembershipCodeAction } from './account-action-types';
import { accountTransport } from './account-action-transport';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The id travels in the path; the body is empty or carries the year to pay for. A malformed id never reaches the API. */
const membershipCodeSchema: FormSchema<{ year?: number }> = {
  safeParse: (value) => {
    const { playerId, year } = value as { playerId?: unknown; year?: unknown };
    if (typeof playerId !== 'string' || !UUID.test(playerId)) return { success: false, error: { issues: [{ path: ['playerId'] }] } };
    if (year === undefined) return { success: true, data: {} };
    return typeof year === 'number' && Number.isInteger(year) ? { success: true, data: { year } } : { success: false, error: { issues: [{ path: ['year'] }] } };
  },
};

/** Asks for the membership memo code of an owned player; the API checks ownership, so a forged id only gets a 404. */
export const requestMembershipCodeAction: MembershipCodeAction = async (_previous, formData) => {
  const playerId = formText(formData, 'playerId');
  const locale = readLocale(formData);
  const transport = accountTransport(formData, PUBLIC_ACCOUNT_ROUTES.membershipPaymentCode(encodeURIComponent(playerId)));
  return runAuthAction(formData, {
    ...transport,
    errorCopy: (code: string) => (code === 'PAYMENT_UNAVAILABLE' ? getDictionary(locale).account.membership.paymentUnavailable : transport.errorCopy(code)),
    schema: membershipCodeSchema,
    raw: (data) => ({ playerId: formText(data, 'playerId'), year: formText(data, 'year') ? Number(formText(data, 'year')) : undefined }),
    onSuccess: (_response, { locale }) => ({ status: 'success', message: getDictionary(locale).account.membership.pendingHint }),
  });
};
