import { getAdminLocale, useAdminLocale, type AdminLocale } from './admin-locale-store.ts';

/** One screen's texts: plain strings, functions that build a string, or small string maps (e.g. one label per role). */
export type CopyTable = Record<string, string | ((...args: never[]) => string) | Readonly<Record<string, string>>>;

export interface Copy<T extends CopyTable> {
  vi: T;
  en: T;
}

/** `en` must have exactly the keys and shapes of `vi`, so a missing English text fails the typecheck. */
export function defineCopy<T extends CopyTable>(copy: { vi: T; en: NoInfer<T> }): Copy<T> {
  return copy;
}

/** For React components: re-renders when the language changes. */
export function useCopy<T extends CopyTable>(copy: Copy<T>): T {
  const locale: AdminLocale = useAdminLocale();
  return copy[locale];
}

/** For code outside React (http client, auth provider): the texts of the language in use right now. */
export function pickCopy<T extends CopyTable>(copy: Copy<T>): T {
  return copy[getAdminLocale()];
}
