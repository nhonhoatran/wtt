'use server';

import { PUBLIC_ACCOUNT_ROUTES, createClaimBody, newProfileClaimBody } from '@kamito/shared';
import { getDictionary } from '../../i18n/get-dictionary';
import { runAuthAction } from '../public-auth/auth-action-runner';
import { readLocale } from '../public-auth/auth-form-fields';
import type { ClaimAction, NewProfileClaimAction } from './account-action-types';
import { accountTransport } from './account-action-transport';
import { claimRaw, newProfileInvalidMessage, newProfileRaw } from './account-form-fields';

export const claimPlayerAction: ClaimAction = async (_previous, formData) => runAuthAction(formData, {
  ...accountTransport(formData, PUBLIC_ACCOUNT_ROUTES.claims),
  schema: createClaimBody,
  raw: claimRaw,
  onSuccess: (_response, { locale }) => ({ status: 'success', message: getDictionary(locale).account.players.claimSent }),
});

/** Never echoes submitted values (name, birth date, club) back in the state and never logs them. */
export const requestNewProfileAction: NewProfileClaimAction = async (_previous, formData) => {
  const { fields } = getDictionary(readLocale(formData)).account.newProfile;
  const generic = getDictionary(readLocale(formData)).account.errors.generic;
  return runAuthAction(formData, {
    ...accountTransport(formData, PUBLIC_ACCOUNT_ROUTES.newProfile),
    schema: newProfileClaimBody,
    raw: newProfileRaw,
    onInvalid: (keys) => ({ status: 'error', message: newProfileInvalidMessage(keys, fields, generic) }),
    onSuccess: (_response, { locale }) => ({ status: 'success', message: getDictionary(locale).account.newProfile.sent }),
  });
};
