/** The API answered 403 PUBLIC_ACCOUNTS_CLOSED while the cached site config still said open. */
export class PublicAccountsClosedError extends Error {
  constructor() {
    super('public accounts are closed');
    this.name = 'PublicAccountsClosedError';
  }
}

/** True for the API's closed refusal: status 403 with `error.code` PUBLIC_ACCOUNTS_CLOSED in the JSON body. */
export async function isAccountsClosedResponse(response: Response): Promise<boolean> {
  if (response.status !== 403) return false;
  const body = (await response.clone().json().catch(() => null)) as { error?: { code?: unknown } } | null;
  return body?.error?.code === 'PUBLIC_ACCOUNTS_CLOSED';
}
