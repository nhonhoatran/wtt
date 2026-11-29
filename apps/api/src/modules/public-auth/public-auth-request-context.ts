import { AsyncLocalStorage } from 'node:async_hooks';
import type { PublicAuthLocale } from '@kamito/shared';

export interface PublicAuthRequestContext {
  locale: PublicAuthLocale;
}

/** Carries the request locale into Better Auth's mail hooks, which receive no request of their own. */
export const publicAuthRequestContext = new AsyncLocalStorage<PublicAuthRequestContext>();

export const DEFAULT_PUBLIC_LOCALE: PublicAuthLocale = 'vi';
