import dayjs from 'dayjs';
import 'dayjs/locale/vi.js';
import { useSyncExternalStore } from 'react';
import { readStoredChoice, writeStoredChoice } from '../components/stored-choice.ts';

export type AdminLocale = 'vi' | 'en';

export const ADMIN_LOCALE_STORAGE_KEY = 'kamito.admin.locale';
const DEFAULT_LOCALE: AdminLocale = 'vi';

export const isAdminLocale = (value: string): value is AdminLocale => value === 'vi' || value === 'en';

/** The remembered choice of this browser; anything but `vi`/`en` is ignored. */
export const readStoredAdminLocale = (): AdminLocale | undefined => readStoredChoice(ADMIN_LOCALE_STORAGE_KEY, isAdminLocale);

let current: AdminLocale = readStoredAdminLocale() ?? DEFAULT_LOCALE;
const listeners = new Set<() => void>();

function applyToDocument(locale: AdminLocale): void {
  dayjs.locale(locale);
  if (typeof document !== 'undefined') document.documentElement.lang = locale;
}
applyToDocument(current);

/** Readable outside React (http client, auth provider). */
export const getAdminLocale = (): AdminLocale => current;

function commit(next: AdminLocale): void {
  if (next === current) return;
  current = next;
  applyToDocument(next);
  listeners.forEach((listener) => listener());
}

/** The user's own pick from the account menu: remembered on this browser. */
export function setAdminLocale(next: AdminLocale): void {
  writeStoredChoice(ADMIN_LOCALE_STORAGE_KEY, next === DEFAULT_LOCALE ? null : next);
  commit(next);
}

/**
 * Called with the `/auth/me` flag. While English is not enabled everyone is on Vietnamese and any remembered
 * English choice is dropped; when it is enabled the remembered choice stays as it is.
 */
export function applyAdminEnglishFlag(enabled: boolean): void {
  if (!enabled) {
    writeStoredChoice(ADMIN_LOCALE_STORAGE_KEY, null);
    commit(DEFAULT_LOCALE);
  }
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useAdminLocale = (): AdminLocale => useSyncExternalStore(subscribe, getAdminLocale, getAdminLocale);
