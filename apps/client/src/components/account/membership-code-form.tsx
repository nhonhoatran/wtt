'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { MembershipCodeAction } from '../../lib/public-account/account-action-types';
import { AuthFormMessages } from '../auth/auth-form-messages';
import { useAuthAction } from '../auth/use-auth-action';
import styles from './account.module.css';

interface MembershipCodeFormProps {
  locale: Locale;
  copy: Dictionary['account'];
  authCopy: Dictionary['auth'];
  playerId: string;
  year: number;
  action: MembershipCodeAction;
}

/** "Lấy mã chuyển khoản": the API issues the code once; the page then refreshes and shows the bank card and QR. Errors stay inside this card. */
export function MembershipCodeForm({ locale, copy, authCopy, playerId, year, action }: MembershipCodeFormProps) {
  const router = useRouter();
  const [state, formAction, pending] = useAuthAction(action, authCopy);
  useEffect(() => { if (state.status === 'success') router.refresh(); }, [state, router]);
  return (
    <form action={formAction} className={styles.cancelForm}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="playerId" value={playerId} />
      <input type="hidden" name="year" value={year} />
      <button type="submit" className={`btn-outline ${styles.button}`} disabled={pending}>{pending ? authCopy.common.sending : copy.membership.getCode}</button>
      <AuthFormMessages state={state} successFallback={copy.membership.pendingHint} errorFallback={copy.errors.generic} />
    </form>
  );
}
