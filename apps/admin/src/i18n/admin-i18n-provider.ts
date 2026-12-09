import type { I18nProvider } from '@refinedev/core';
import { en } from './en.ts';
import { setAdminLocale, isAdminLocale, getAdminLocale, type AdminLocale } from './admin-locale-store.ts';
import { interpolate, vi } from './vi.ts';

const DICTIONARIES: Record<AdminLocale, Record<string, string>> = { vi, en };

/** Refine's provider for one language; `app.tsx` builds a new one when the language changes so Refine re-renders its texts. */
export function createAdminI18nProvider(locale: AdminLocale): I18nProvider {
  const dictionary = DICTIONARIES[locale];
  return {
    translate: (key, options, defaultMessage) => interpolate(dictionary[key] ?? defaultMessage ?? key, options),
    changeLocale: async (next) => {
      if (isAdminLocale(next)) setAdminLocale(next);
    },
    getLocale: () => getAdminLocale(),
  };
}
