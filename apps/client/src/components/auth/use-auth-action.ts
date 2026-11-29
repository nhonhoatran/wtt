'use client';

import { unstable_rethrow } from 'next/navigation';
import { useActionState } from 'react';
import type { Dictionary } from '../../i18n/get-dictionary';
import { type AuthAction, type AuthActionState, IDLE_AUTH_STATE } from '../../lib/public-auth/auth-action-state';

/** useActionState with a generic error fallback when the server action throws (same shape as ContactForm). */
export function useAuthAction(action: AuthAction, copy: Dictionary['auth']) {
  const safeAction = async (previous: AuthActionState, data: FormData): Promise<AuthActionState> => {
    try { return await action(previous, data); }
    catch (error) {
      // A server action's redirect() / notFound() arrives as a rejection; it must keep navigating, not show an error.
      unstable_rethrow(error);
      return { status: 'error', message: copy.common.error };
    }
  };
  return useActionState(safeAction, IDLE_AUTH_STATE);
}
