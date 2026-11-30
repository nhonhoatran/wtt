// No React here: the provider registers the handler, the transport callers only ask.
type ReloginHandler = (code: string) => Promise<boolean>;

let handler: ReloginHandler | null = null;

/** Codes that mean "the session is gone" while the page still holds the user's work. ACCOUNT_DISABLED is not one: it goes to /login. */
const RELOGIN_CODES = new Set(['SESSION_IDLE_TIMEOUT', 'SESSION_EXPIRED', 'UNAUTHORIZED']);

export const isReloginCode = (code: string): boolean => RELOGIN_CODES.has(code);

export function setReloginHandler(next: ReloginHandler | null): void {
  handler = next;
}

export const hasReloginHandler = (): boolean => handler !== null;

/** Resolves true once the user signed back in as the same account; false when nobody can (no handler, cancelled, other outcome). */
export async function requestRelogin(code: string): Promise<boolean> {
  return handler ? handler(code) : false;
}
