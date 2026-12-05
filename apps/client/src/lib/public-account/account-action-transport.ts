import { getDictionary } from '../../i18n/get-dictionary';
import { readLocale } from '../public-auth/auth-form-fields';
import { accountErrorMessage, ownAccountErrorMessage } from './account-error-copy';
import { callPublicAccount } from './public-account-api';

/** Runner options shared by every account action: POST to one account path with the visitor session and localized API errors. */
export function accountTransport(formData: FormData, path: string) {
  const errors = getDictionary(readLocale(formData)).account.errors;
  return {
    send: (call: Parameters<typeof callPublicAccount>[1]) => callPublicAccount(path, call),
    errorCopy: (code: string) => accountErrorMessage(errors, code),
    ownErrorCopy: (code: string) => ownAccountErrorMessage(errors, code),
    forwardSession: true as const,
  };
}
