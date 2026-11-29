'use server';

import { PUBLIC_AUTH_ROUTES, PUBLIC_SESSION_COOKIE, publicSignInBody, publicSignUpBody } from '@kamito/shared';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { AuthAction } from './auth-action-state';
import { runAuthAction } from './auth-action-runner';
import { safeRegisterNext } from '../public-account/safe-next-path';
import { formText, readLocale } from './auth-form-fields';
import { callPublicAuth } from './public-auth-api';
import { relaySetCookies } from './relay-set-cookie';

const checked = (value: string) => value === 'on' || value === 'true';

export const signUpAction: AuthAction = async (_previous, formData) => runAuthAction(formData, {
  route: PUBLIC_AUTH_ROUTES.signUp,
  schema: publicSignUpBody,
  raw: (data, locale) => ({
    name: formText(data, 'name'),
    email: formText(data, 'email'),
    password: formText(data, 'password'),
    locale,
    acceptPrivacy: checked(formText(data, 'acceptPrivacy')),
    website: formText(data, 'website'),
  }),
  honeypotSuccess: (copy) => copy.signUp.success,
  onSuccess: (_response, { copy }) => ({ status: 'success', message: copy.signUp.success }),
});

export const signInAction: AuthAction = async (_previous, formData) => {
  const result = await runAuthAction(formData, {
    route: PUBLIC_AUTH_ROUTES.signIn,
    schema: publicSignInBody,
    raw: (data, locale) => ({ email: formText(data, 'email'), password: formText(data, 'password'), locale }),
    unauthorized: (copy) => copy.signIn.invalid,
    onSuccess: (response, { cookieStore }) => {
      relaySetCookies(response, cookieStore);
      return { status: 'success' };
    },
  });
  // redirect() throws NEXT_REDIRECT, so it must stay outside the try/catch inside the runner.
  if (result.status === 'success') {
    const locale = readLocale(formData);
    redirect(safeRegisterNext(locale, formText(formData, 'next')) ?? `/${locale}/account`);
  }
  return result;
};

export const signOutAction: AuthAction = async (_previous, formData) => {
  const locale = readLocale(formData);
  const store = await cookies();
  const sessionCookie = store.get(PUBLIC_SESSION_COOKIE)?.value;
  if (sessionCookie) {
    try {
      relaySetCookies(await callPublicAuth(PUBLIC_AUTH_ROUTES.signOut, { sessionCookie }), store);
    } catch {
      // The API is unreachable: still drop the cookie from this browser below.
    }
    store.delete({ name: PUBLIC_SESSION_COOKIE, path: '/', secure: true, httpOnly: true });
  }
  redirect(`/${locale}`);
};
