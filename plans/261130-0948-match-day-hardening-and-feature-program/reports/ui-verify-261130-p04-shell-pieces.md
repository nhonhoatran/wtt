# UI verify — P04 shell pieces (c1 offline banner, c2 re-login modal)

Checker: separate agent (not the author). Worktree `F:\wtt-wt\p04`, uncommitted diff + untracked files, read 2026-11-30.
Against: `ui-consistency-checklist.md` sections (c1), (c2) and their copy rows (offline, re-login). Bound as the checklist names: `apps/admin` + its libraries.
Calibration (planted-difference proof) is the dispatcher's step; none was run by this checker.

## (c1) `apps/admin/src/layout/offline-banner.tsx` against layout

| Line | Result | Where |
|---|---|---|
| where it lives | PASS | new file beside shell pieces; first child of `<Layout.Content>` (admin-layout.tsx:49-51), under the header, every shell page. Not on /login or print (Q3 default). Not sticky (Q3 default). admin-layout 65→67 lines. |
| element | PASS | `Alert type="warning" showIcon`, no `banner` (offline-banner.tsx:23) |
| spacing | PASS | `marginBottom: token.margin` (offline-banner.tsx:23), as player-edit.tsx:38 / login-page.tsx:37 |
| content | PASS | message "Mất kết nối", description "Kiểm tra mạng rồi thử lại." — same sentence as the transport's NETWORK_ERROR (now http-client.ts:103) |
| when | DIFFERS, on purpose — lead to accept | Checklist: shown while the browser reports offline. Built: `!onlineManager.isOnline() \|\| hasNetworkFailure()` (offline-banner.tsx:16); the failure flag is set by any request that never reached the server (http-client.ts:103) and cleared only by the next request that gets an answer (http-client.ts:117). Reason given in the code (venue Wi-Fi reports online while dead). Consequence: after a failure, the browser being online again does not hide the banner until some request answers. No change asked unless the lead declines; if declined, fix = drop `\|\| hasNetworkFailure()` at :16 and the `subscribeNetworkFailure` half of `subscribe` (:6-13). |
| reuse / theme | PASS | antd Alert + `token.margin`; `onlineManager`; no new theme entry |

## (c2) `apps/admin/src/components/re-login-modal.tsx` against step-up-modal.tsx (level 3)

| Line | Result | Where |
|---|---|---|
| where it lives | PASS | new file beside step-up-modal.tsx; `<ReloginProvider>` wraps `<StepUpProvider>` inside `<Refine>`/`<AntdApp>` (app.tsx:96,141); app.tsx +3 lines |
| how it runs | PASS (for the paths wired) | waiters list, resolve true → caller retries the same call (re-login-modal.tsx:32-63; use-api-mutation.ts:58-59); Refine data errors open it via auth-provider.ts:55-58 and refetch on success (re-login-modal.tsx:89). No success toast. See "visible change" for reach. |
| modal props | PASS | title, okText, cancelText, confirmLoading, onOk, onCancel, `zIndex={STEP_UP_Z_INDEX}` (exported, step-up-modal.tsx:8; no second 2000), destroyOnHidden (re-login-modal.tsx:107-116) |
| form | PASS | `Form layout="vertical" preserve={false} onFinish`, `name="password" label="Mật khẩu"`, rule 'Nhập mật khẩu', `Input.Password autoFocus autoComplete="current-password"` (re-login-modal.tsx:120-123) |
| account | PASS | "Tài khoản: {email}" as text, not editable (re-login-modal.tsx:119); sign-in uses the held `user.email` (:75); other account → hard reload (:77-81) |
| why it opened | PASS, with one gap | `Alert type="info" showIcon` + `marginBottom: token.margin` above the field, from `REASON_MESSAGES` (re-login-modal.tsx:102,118), same element as login-page.tsx:37. Gap: see `UNAUTHORIZED` below — for that code no reason is shown. |
| words | PASS | title "Đăng nhập lại để tiếp tục" (copy row), okText "Đăng nhập" (login-page.tsx:54), cancel "Đăng xuất" (Q3 proposal, admin-header.tsx:41) |
| refusal | PASS | `form.setFields([{ name: 'password', errors: [loginErrorMessage(error)] }])` (re-login-modal.tsx:91), exported from auth-provider.ts:12; no new strings |
| visible change | PARTIAL — scope note | Opens for Refine data-hook 401s (auth-provider.ts:55) and `useApiMutation` callers (1 migrated file so far: player-claim-decision-modal.tsx). The other ~38 .tsx files that call `apiFetch` directly still show their own error on a 401, and a remount of `AuthGate` with a 401 still navigates to /login (auth-gate.tsx:22). If P04 is meant to cover all writes, this is incomplete; if migration is later phases, record it there. |
| which codes (Q3) | DIFFERS from the recorded default | Q3 default: SESSION_IDLE_TIMEOUT, SESSION_EXPIRED open it. Built: also `'UNAUTHORIZED'` (relogin-request.ts:7) — the API's generic "Not signed in" (session-resolver.service.ts:29,41). `REASON_MESSAGES` has no UNAUTHORIZED key, so the modal opens with no reason line. Fix, unless the validation interview answered otherwise: remove `'UNAUTHORIZED'` from `RELOGIN_CODES` at relogin-request.ts:7 — or keep it and have a person approve a new reason string for it. ACCOUNT_DISABLED → /login: PASS. |

## Found, not carried by the checklist

1. **Clicking outside the dialog signs the user out.** antd 5.29.3 `Modal` defaults `maskClosable` to true, and `onCancel` here is `settle(false); logout()` (re-login-modal.tsx:97-100,114). Mask click, Esc and the X all sign out and drop what the user typed — the reference's cancel is harmless, this one is not. The family already locks dialogs whose dismissal loses work: temp-password-modal.tsx:21 `maskClosable={false}`; draw-wizard.tsx:32, auto-schedule-modal.tsx:49. Fix: add `maskClosable={false}` to the Modal at re-login-modal.tsx:107-116 (and consider `keyboard={false} closable={false}` so sign-out happens only from the labelled "Đăng xuất" button — lead's call).
2. **Re-login screenshots do not show the re-login modal.** `1440-relogin.png` and `390-relogin.png` show the decision modal under a second mask with no re-login dialog visible — captured during antd's zoom-in animation (request-foundation.browser.mjs:83-87; `toBeVisible` passes at opacity 0). Fix: before the screenshot at :87, wait for the dialog to finish animating, e.g. `await expect(relogin(page).locator('.ant-modal')).toHaveCSS('opacity', '1')` or `await page.waitForTimeout(400)`, then re-capture. The offline screenshots are fine: banner at the top of the content, warning colours, sits under the header at 1440 and 390.
3. Minor, password managers: the dialog has a `current-password` field but no `username` field, so browsers may not offer the saved password for the account. Optional: hidden `<input autoComplete="username" value={user.email} readOnly hidden />` in the form. Not a family convention either way (login-page.tsx:48 has a visible one).
4. Minor, on screen together: when a write fails offline the banner's "Kiểm tra mạng rồi thử lại." repeats the inline error's second sentence (1440-offline.png). Expected from reusing the string; mention only.

## True, but not this task's
- step-up-modal.tsx:70 labels the field "Mật khẩu của bạn"; the re-login modal follows the checklist ("Mật khẩu", login-page.tsx:50). Not a defect of either page.

## Not evaluated (needs a browser)
- The re-login modal as rendered (size, spacing of Alert / account line / field, 390px fit, stacking against an open drawer or step-up modal at the same z-index 2000) — screenshots were taken mid-animation (item 2).
- Focus: autoFocus landing in the password field when opened over another modal; focus return after closing; screen-reader announcement of the warning Alert appearing.
- Banner behaviour when the browser comes back online with no request in flight (does React Query's reconnect refetch clear the failure flag on every shell page?).
- antd token numbers (`token.margin` etc.) — node_modules blocked; recorded by name only, as in the checklist.

## Cost
2 pages compared (offline-banner.tsx, re-login-modal.tsx) plus their mount points; about 14 project files opened (diff, 3 new files, step-up, login-page, auth-provider, current-user, auth-gate, use-api-mutation, relogin-request, browser test, 4 screenshots) and about 8 searches (Bash grep). Estimate; no other checkers.
