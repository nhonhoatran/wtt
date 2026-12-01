'use client';

import { useRouter } from 'next/navigation';
import { type ChangeEvent, type FormEvent, startTransition, useEffect, useRef, useState } from 'react';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { ReceiptUploadAction } from '../../lib/public-account/account-action-types';
import { downscaleReceipt, isReceiptType } from '../../lib/public-account/receipt-downscale';
import type { AuthActionState } from '../../lib/public-auth/auth-action-state';
import { AuthField } from '../auth/auth-field';
import { AuthFormMessages } from '../auth/auth-form-messages';
import { useAuthAction } from '../auth/use-auth-action';
import styles from './account.module.css';

interface ReceiptUploadFormProps {
  locale: Locale;
  copy: Dictionary['account'];
  authCopy: Dictionary['auth'];
  registrationId: string;
  action: ReceiptUploadAction;
}

/**
 * The picked image is redrawn smaller in the browser (a phone photo is several MB; server actions take 1 MB)
 * and only that copy is sent. Picking again and sending replaces the earlier receipt.
 */
export function ReceiptUploadForm({ locale, copy, authCopy, registrationId, action }: ReceiptUploadFormProps) {
  const t = copy.registrations.receipt;
  const invalidCopy = copy.errors.RECEIPT_INVALID;
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useAuthAction(action, authCopy);
  const [picked, setPicked] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const filesOf = () => (formRef.current?.elements.namedItem('receipt') as HTMLInputElement | null)?.files;
  // A file chosen before hydration fires no change event the handler could see.
  useEffect(() => { if ((filesOf()?.length ?? 0) > 0) setPicked(true); }, []);
  useEffect(() => {
    if (state.status !== 'success') return;
    formRef.current?.reset();
    setPicked(false);
    router.refresh();
  }, [state, router]);

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    setPicked((event.target.files?.length ?? 0) > 0);
    setLocalError(null);
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get('receipt');
    if (!(file instanceof File) || !isReceiptType(file.type)) { setLocalError(invalidCopy); return; }
    setPreparing(true);
    try {
      const small = await downscaleReceipt(file);
      if (!small) { setLocalError(invalidCopy); return; }
      data.set('receipt', new File([small], 'receipt.jpg', { type: small.type }));
      setLocalError(null);
      startTransition(() => formAction(data));
    } catch {
      setLocalError(invalidCopy);
    } finally {
      setPreparing(false);
    }
  };

  const shown: AuthActionState = localError ? { status: 'error', message: localError } : state;
  return (
    <form ref={formRef} onSubmit={(event) => void onSubmit(event)} className={styles.form}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="registrationId" value={registrationId} />
      <AuthField type="file" name="receipt" accept="image/jpeg,image/png,image/webp" label={t.label} hint={t.hint} onChange={onChange} />
      <button type="submit" className={`btn-outline ${styles.button}`} disabled={!picked || preparing || pending}>
        {preparing || pending ? authCopy.common.sending : t.submit}
      </button>
      <AuthFormMessages state={shown} successFallback={t.sent} errorFallback={copy.errors.generic} />
    </form>
  );
}
