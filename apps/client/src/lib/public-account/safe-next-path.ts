import { isLocale } from '../../i18n/locales';

const REGISTER_NEXT = /^\/(vi|en)\/account\/register\/[a-z0-9-]{1,120}$/;

/** Sign-in may continue only to the register page of the same locale; anything else returns null (open-redirect guard). */
export function safeRegisterNext(locale: string, value: string | null | undefined): string | null {
  if (!value || !isLocale(locale)) return null;
  const match = REGISTER_NEXT.exec(value);
  return match && match[1] === locale ? value : null;
}
