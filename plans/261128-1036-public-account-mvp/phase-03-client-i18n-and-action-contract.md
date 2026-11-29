# Phase 03 — Client i18n + action-state contract (Wave 0)

**File ownership:** `apps/client/src/i18n/vi.json`, `apps/client/src/i18n/en.json`, `apps/client/src/lib/public-auth/auth-action-state.ts`

## Context Links
- [scout §i18n, §UI](../reports/scout-261128-1309-public-account-client-api.md)
- `apps/client/src/i18n/get-dictionary.ts` (`Dictionary = typeof vi`, `format()`), `apps/client/tests/i18n-keys.test.ts`
- `apps/client/src/app/[locale]/contact/actions.ts` (`ContactActionState` shape to mirror)

## Overview
Priority P1. Status: done, verified locally 2026-11-28 (not committed). Adds **all** dictionary keys and the shared server-action state type up front, so 06 (actions) and 07 (UI) run in parallel without touching the JSON files.

## Key Insights
- `Dictionary` type comes from `vi.json`; missing keys are compile errors, so 06/07 get typed copy for free.
- Parity test fails if vi/en key sets differ.
- Enumeration-safe copy: sign-up/resend/forgot success text must not say whether the address exists ("Nếu email hợp lệ, chúng tôi đã gửi…").

## Requirements
### Contract C5: `auth-action-state.ts` (no `'use server'`, plain types)
```ts
export type AuthField = 'name' | 'email' | 'password' | 'token';
export interface AuthActionState { status: 'idle' | 'success' | 'error'; message?: string; fieldErrors?: Partial<Record<AuthField, string>>; code?: 'EMAIL_NOT_VERIFIED' | 'INVALID_TOKEN' }
export type AuthAction = (previous: AuthActionState, formData: FormData) => Promise<AuthActionState>;
export const IDLE_AUTH_STATE: AuthActionState = { status: 'idle' };
```
`code` lets UI show the resend form after `EMAIL_NOT_VERIFIED` / the "request new link" CTA after `INVALID_TOKEN`.

### Contract C6: dictionary keys (both files, same keys)
- `nav.account`, `nav.signIn`
- `auth.common`: `email, password, name, newPassword, submit, sending, error, rateLimited, unavailable, jsRequired, passwordHint` (`format` vars `{min}`,`{max}`)
- `auth.validation`: `name, email, password, token`
- `auth.signIn`: `title, metaTitle, submit, invalid, notVerified, forgotLink, signUpLink, resetDone`
- `auth.signUp`: `title, metaTitle, submit, success, signInLink`
- `auth.verify`: `title, metaTitle, intro, submit, invalid, missingToken`
- `auth.resend`: `title, submit, success`
- `auth.forgot`: `title, metaTitle, intro, submit, success`
- `auth.reset`: `title, metaTitle, submit, invalid, missingToken`
- `auth.account`: `title, metaTitle, emailLabel, nameLabel, saveName, saved, signOut, memberSince`
- Proxy 429 text is not a dictionary key: `proxy.ts` keeps inline vi/en strings like the contact branch (no dictionary import in proxy).

## Architecture
Pure data + types. No runtime code beyond the constant.

## Related Code Files
- Modify: `vi.json`, `en.json`. Create: `apps/client/src/lib/public-auth/auth-action-state.ts`. Delete: none.

## Implementation Steps
1. Add keys above to `vi.json` (Vietnamese, natural tone matching `contact.*`) and `en.json`.
2. Generic, non-enumerating success copy for sign-up, resend, forgot.
   - Privacy consent keys: `auth.signUp.privacyLabel` ("Tôi đồng ý với {link}" / "I agree to the {link}"), `auth.signUp.privacyLinkText` ("chính sách bảo mật" / "privacy policy"), `auth.validation.privacyRequired`.
3. Create `auth-action-state.ts` exactly as C5.
4. Run parity test and typecheck.

## Todo List
- [x] vi/en keys added with identical structure
- [x] Enumeration-safe copy reviewed
- [x] `auth-action-state.ts` created

## Success Criteria
- [x] Client unit suite passes (227/227, includes `i18n-keys` parity test); `pnpm typecheck` 18/18 passes.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| 06/07 need a key not listed | M×L | They report it; 08 (owner of late i18n fixes after W1) adds it. No W1 edits to JSON |
| Copy leaks existence | L×H | Reviewed in step 2; P04 parity e2e covers API side |

## Security Considerations
No secrets. Copy must not echo user input unescaped (React escapes by default).

## Next Steps
Unblocks 06, 07. Rollback: revert commit.
