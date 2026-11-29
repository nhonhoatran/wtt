'use server';

import { PUBLIC_AUTH_ROUTES, publicEmailBody, publicResetPasswordBody, publicTokenBody } from '@kamito/shared';
import { redirect } from 'next/navigation';
import type { AuthAction } from './auth-action-state';
import { runAuthAction } from './auth-action-runner';
import { formText, readLocale } from './auth-form-fields';
import { relaySetCookies } from './relay-set-cookie';

const emailRaw = (data: FormData, locale: string) => ({ email: formText(data, 'email'), locale, website: formText(data, 'website') });

export const verifyEmailAction: AuthAction = async (_previous, formData) => {
  const result = await runAuthAction(formData, {
    route: PUBLIC_AUTH_ROUTES.verifyEmail,
    schema: publicTokenBody,
    raw: (data) => ({ token: formText(data, 'token') }),
    invalidToken: (copy) => copy.verify.invalid,
    onSuccess: (response, { cookieStore }) => {
      relaySetCookies(response, cookieStore);
      return { status: 'success' };
    },
  });
  if (result.status === 'success') redirect(`/${readLocale(formData)}/account`);
  return result;
};

export const resendVerificationAction: AuthAction = async (_previous, formData) => runAuthAction(formData, {
  route: PUBLIC_AUTH_ROUTES.resendVerification,
  schema: publicEmailBody,
  raw: emailRaw,
  honeypotSuccess: (copy) => copy.resend.success,
  onSuccess: (_response, { copy }) => ({ status: 'success', message: copy.resend.success }),
});

export const forgotPasswordAction: AuthAction = async (_previous, formData) => runAuthAction(formData, {
  route: PUBLIC_AUTH_ROUTES.forgotPassword,
  schema: publicEmailBody,
  raw: emailRaw,
  honeypotSuccess: (copy) => copy.forgot.success,
  onSuccess: (_response, { copy }) => ({ status: 'success', message: copy.forgot.success }),
});

/** The form posts the new password as `newPassword` (or `password`) plus a hidden `token`. */
export const resetPasswordAction: AuthAction = async (_previous, formData) => {
  const result = await runAuthAction(formData, {
    route: PUBLIC_AUTH_ROUTES.resetPassword,
    schema: publicResetPasswordBody,
    raw: (data) => ({ token: formText(data, 'token'), newPassword: formText(data, 'newPassword') || formText(data, 'password') }),
    invalidToken: (copy) => copy.reset.invalid,
    onSuccess: () => ({ status: 'success' }),
  });
  if (result.status === 'success') redirect(`/${readLocale(formData)}/sign-in?reset=1`);
  return result;
};
