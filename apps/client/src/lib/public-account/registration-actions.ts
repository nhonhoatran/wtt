'use server';

import { PUBLIC_ACCOUNT_ROUTES, createRegistrationBody } from '@kamito/shared';
import { redirect } from 'next/navigation';
import { getDictionary } from '../../i18n/get-dictionary';
import { runAuthAction } from '../public-auth/auth-action-runner';
import { readLocale } from '../public-auth/auth-form-fields';
import type { AuthActionState } from '../public-auth/auth-action-state';
import type { CancelRegistrationAction, RegistrationAction } from './account-action-types';
import { accountTransport } from './account-action-transport';
import { cancelRegistrationRaw, cancelRegistrationSchema, registrationRaw } from './account-form-fields';

export const submitRegistrationAction: RegistrationAction = async (_previous, formData) => {
  const locale = readLocale(formData);
  let needsReview = false;
  let awaitingPayment = false;
  const result: AuthActionState = await runAuthAction(formData, {
    ...accountTransport(formData, PUBLIC_ACCOUNT_ROUTES.registrations),
    schema: createRegistrationBody,
    raw: registrationRaw,
    onSuccess: async (response) => {
      const body = (await response.json().catch(() => null)) as { data?: { needsReview?: unknown; payment?: { state?: unknown } | null } } | null;
      needsReview = body?.data?.needsReview === true;
      awaitingPayment = body?.data?.payment?.state === 'AWAITING';
      return { status: 'success' };
    },
  });
  // redirect() throws NEXT_REDIRECT, so it stays outside the try/catch blocks inside the runner.
  if (result.status === 'success') redirect(`/${locale}/account?registered=1${needsReview ? '&review=1' : ''}${awaitingPayment ? '&pay=1' : ''}`);
  return result;
};

export const cancelRegistrationAction: CancelRegistrationAction = async (_previous, formData) => {
  const id = cancelRegistrationRaw(formData).registrationId;
  return runAuthAction(formData, {
    ...accountTransport(formData, PUBLIC_ACCOUNT_ROUTES.cancel(encodeURIComponent(id))),
    schema: cancelRegistrationSchema,
    raw: cancelRegistrationRaw,
    onSuccess: (_response, { locale }) => ({ status: 'success', message: getDictionary(locale).account.registrations.cancelled }),
  });
};
