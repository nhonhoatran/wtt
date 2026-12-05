/** Dictionary `account.errors` shape; `generic` is the fallback for any code without its own copy. */
export type AccountErrorCopy = Record<string, string> & { generic: string };

/** The code's own copy, or undefined when it has none (no generic fallback). */
export function ownAccountErrorMessage(copy: AccountErrorCopy, code: string): string | undefined {
  return code !== 'generic' && Object.hasOwn(copy, code) ? copy[code] || undefined : undefined;
}

/** Visitor-facing message for an API error code; unknown or missing codes get the generic copy. */
export function accountErrorMessage(copy: AccountErrorCopy, code: unknown): string {
  if (typeof code !== 'string' || code === 'generic' || !Object.hasOwn(copy, code)) return copy.generic;
  return copy[code] || copy.generic;
}
