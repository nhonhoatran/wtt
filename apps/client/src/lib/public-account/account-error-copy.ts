/** Dictionary `account.errors` shape; `generic` is the fallback for any code without its own copy. */
export type AccountErrorCopy = Record<string, string> & { generic: string };

/** 422 codes whose own copy replaces the validation fallback; any other 422 keeps today's result (ENTRY_INELIGIBLE's copy would read like the under-review notice). */
export const OWN_COPY_422_CODES: readonly string[] = ['TEAM_REGISTRATION_UNSUPPORTED', 'MEMBERSHIP_REQUIRED'];

/** The copy of an allowlisted 422 code, or undefined (no generic fallback). */
export function ownAccountErrorMessage(copy: AccountErrorCopy, code: string): string | undefined {
  return OWN_COPY_422_CODES.includes(code) && Object.hasOwn(copy, code) ? copy[code] || undefined : undefined;
}

/** Visitor-facing message for an API error code; unknown or missing codes get the generic copy. */
export function accountErrorMessage(copy: AccountErrorCopy, code: unknown): string {
  if (typeof code !== 'string' || code === 'generic' || !Object.hasOwn(copy, code)) return copy.generic;
  return copy[code] || copy.generic;
}
