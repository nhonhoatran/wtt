'use server';

import { PUBLIC_ACCOUNT_ROUTES, PUBLIC_SESSION_COOKIE, playerLookupQuery, type PublicPlayerLookupItem } from '@kamito/shared';
import { cookies, headers } from 'next/headers';
import { getDictionary } from '../../i18n/get-dictionary';
import { DEFAULT_LOCALE, isLocale } from '../../i18n/locales';
import { clientIp } from '../public-rate-limit';
import type { PlayerLookupAction } from './account-action-types';
import { accountErrorMessage } from './account-error-copy';
import { callPublicAccount } from './public-account-api';

export const lookupPlayersAction: PlayerLookupAction = async (rawInput) => {
  // A server action argument is untrusted: a null or non-object call must not throw.
  const input = typeof rawInput === 'object' && rawInput !== null ? rawInput : ({} as Partial<typeof rawInput>);
  const locale = isLocale(input.locale) ? input.locale : DEFAULT_LOCALE;
  const dictionary = getDictionary(locale);
  const errors = dictionary.account.errors;
  const parsed = playerLookupQuery.safeParse({ q: input.q, purpose: input.purpose, ...(input.subEventId ? { subEventId: input.subEventId } : {}) });
  if (!parsed.success) return { ok: false, message: dictionary.account.players.searchHint };
  const ip = clientIp(await headers());
  const sessionCookie = (await cookies()).get(PUBLIC_SESSION_COOKIE)?.value;
  if (ip === 'unknown' || !sessionCookie) return { ok: false, message: errors.generic };

  const query = new URLSearchParams({ q: parsed.data.q, purpose: parsed.data.purpose });
  if (parsed.data.subEventId) query.set('subEventId', parsed.data.subEventId);
  let response: Response;
  try {
    response = await callPublicAccount(`${PUBLIC_ACCOUNT_ROUTES.lookup}?${query}`, { method: 'GET', ip, sessionCookie });
  } catch {
    return { ok: false, message: dictionary.auth.common.unavailable };
  }
  if (response.status === 429) return { ok: false, message: dictionary.auth.common.rateLimited };
  if (response.status === 503) return { ok: false, message: dictionary.auth.common.unavailable };
  const body = (await response.json().catch(() => null)) as { data?: PublicPlayerLookupItem[]; error?: { code?: unknown } } | null;
  if (!response.ok) return { ok: false, message: accountErrorMessage(errors, body?.error?.code) };
  return { ok: true, items: Array.isArray(body?.data) ? body.data : [] };
};
