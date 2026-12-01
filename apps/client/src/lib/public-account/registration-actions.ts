'use server';

import { PUBLIC_ACCOUNT_ROUTES, createRegistrationBody } from '@kamito/shared';
import { redirect } from 'next/navigation';
import { getDictionary } from '../../i18n/get-dictionary';
import { runAuthAction } from '../public-auth/auth-action-runner';
import { readLocale, validationState } from '../public-auth/auth-form-fields';
import type { AuthActionState } from '../public-auth/auth-action-state';
import type { CancelRegistrationAction, RegistrationAction } from './account-action-types';
import { accountTransport } from './account-action-transport';
import { cancelRegistrationRaw, cancelRegistrationSchema, isPartnerKey, mentionsPartner, registrationRaw } from './account-form-fields';

export const submitRegistrationAction: RegistrationAction = async (_previous, formData) => {
  const locale = readLocale(formData);
  let needsReview = false;
  let awaitingPayment = false;
  let partnerRefused = false;
  const dictionary = getDictionary(locale);
  const partnerInvalid: AuthActionState = { status: 'error', message: dictionary.account.register.partnerInvalid };
  const transport = accountTransport(formData, PUBLIC_ACCOUNT_ROUTES.registrations);
  const result: AuthActionState = await runAuthAction(formData, {
    ...transport,
    // The shared runner maps a 422 by its first key only; a typed partner's keys are `partner.<field>`, so the answer is read here.
    send: async (call) => {
      const response = await transport.send(call);
      if (response.status === 422 && mentionsPartner(await response.clone().json().catch(() => null))) partnerRefused = true;
      return response;
    },
    schema: createRegistrationBody,
    raw: registrationRaw,
    onInvalid: (keys) => (keys.some(isPartnerKey) ? partnerInvalid : validationState(keys, dictionary.auth)),
    onSuccess: async (response) => {
      const body = (await response.json().catch(() => null)) as { data?: { needsReview?: unknown; payment?: { state?: unknown } | null } } | null;
      needsReview = body?.data?.needsReview === true;
      awaitingPayment = body?.data?.payment?.state === 'AWAITING';
      return { status: 'success' };
    },
  });
  if (partnerRefused && result.status === 'error') return partnerInvalid;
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
