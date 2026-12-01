'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { CancelRegistrationAction } from '../../lib/public-account/account-action-types';
import { AuthFormMessages } from '../auth/auth-form-messages';
import { useAuthAction } from '../auth/use-auth-action';
import styles from './account.module.css';

interface CancelRegistrationFormProps {
  locale: Locale;
  copy: Dictionary['account'];
  authCopy: Dictionary['auth'];
  registrationId: string;
  /** Which warning the confirm shows: money received, a receipt already sent, or none. */
  confirm: 'plain' | 'receipt' | 'paid';
  action: CancelRegistrationAction;
}

export function CancelRegistrationForm({ locale, copy, authCopy, registrationId, confirm, action }: CancelRegistrationFormProps) {
  const router = useRouter();
  const [state, formAction, pending] = useAuthAction(action, authCopy);
  useEffect(() => { if (state.status === 'success') router.refresh(); }, [state, router]);
  const confirmText = { plain: copy.registrations.cancelConfirm, receipt: copy.registrations.cancelConfirmReceipt, paid: copy.registrations.cancelConfirmPaid }[confirm];
  return (
    <form
      action={formAction}
      className={styles.cancelForm}
      onSubmit={(event) => { if (!window.confirm(confirmText)) event.preventDefault(); }}
    >
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="registrationId" value={registrationId} />
      <button type="submit" className={`btn-outline ${styles.button}`} disabled={pending}>{pending ? authCopy.common.sending : copy.registrations.cancel}</button>
      <AuthFormMessages state={state} successFallback={copy.registrations.cancelled} errorFallback={copy.errors.generic} />
    </form>
  );
}
