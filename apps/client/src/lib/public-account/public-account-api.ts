import { PUBLIC_ACCOUNT_SEGMENT } from '@kamito/shared';
import { callInternalPublicApi, type PublicAuthCall } from '../public-auth/public-auth-api';

/**
 * Server-only call into `/api/v1/public/account/*`. Same rules as callPublicAuth: SSR secret, no-store,
 * only the public session cookie forwarded, never publicGet() or a shared cache (answers are per visitor).
 */
export const callPublicAccount = (path: string, call: PublicAuthCall = {}): Promise<Response> =>
  callInternalPublicApi(`${PUBLIC_ACCOUNT_SEGMENT}/${path}`, call);
