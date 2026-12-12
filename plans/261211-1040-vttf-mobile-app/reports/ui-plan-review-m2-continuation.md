# M2 continuation — native umpire UI plan review

2026-12-11. Role: ui-ux-designer. Read-only review of the existing M1 screens, staff transport/contracts, point queue and mobile API controllers. No device or browser execution in this review.

**Verdict: proceed with the reviewed M2 plan, subject to the lifecycle and result gates below.** Reuse the existing navy/red VTTF components and typed Vietnamese/English copy. All new controls need a minimum 48 px target, visible text labels, accessible input labels and a layout that wraps on a 390 px phone with larger text.

## Minimal screen flow

| Surface | Content and available actions |
|---|---|
| Fifth tab: Trọng tài / Umpire | Public tabs remain usable without signing in. Signed-out users see the issued-account explanation, email/password form and sign-in feedback. No account registration. Never persist the password. |
| Mandatory password change | Keep the authenticated token while `mustChangePassword` is true. Require current/new/confirmation fields; accept the fresh token returned by rotation. Offer sign-out and public browsing; no private match requests until rotation succeeds. |
| Assigned matches | Show account name and sign-out; filter OPEN/LIVE/OFFICIAL, search and paginate. Each card shows event, discipline, match number, sides, table, event-local time and status. Scope comes from the API; desk roles may see all matches, so label accordingly rather than claiming every result is assigned. Loading/retry/empty/permission-denied states are distinct. |
| Match detail | Show stable side names, format, mode and server status before actions. Fetch detail and `/live` together: `StaffMatchDetail` does not contain the scoring mode. `isTie` matches need an explicit unsupported notice/read-only state for this slice. Start uses the current `expectedVersion`; OFFICIAL results are read-only. |
| GAME panel | Enter scores by game with numeric keyboard, clear labels for both sides and add/remove controls within format limits. Save partial progress explicitly with `expectedVersion`; preserve unsaved edits on failed saves and on background refresh. Version conflict must show a reload/discard choice before replacing edits. |
| POINT panel | Two large score buttons labelled with side names, current game and games won; undo and current-game correction. Show “Saved on this device”, pending count and sending/offline/held/conflict state. Use the queue's derived view; never calculate a second independent score reducer in UI. |
| Finish and confirmation | “Kết thúc trận / Finish match” records the end of play. A separate review step shows both names, all saved games, result type and winner before “Xác nhận kết quả / Confirm result”. Use `matches.confirm` and current version. Normal result requires decided score; retirement needs an explicit winner and server validation. UMPIRE may select NORMAL/RETIRED only; use shared `resultTypesFor` for other roles. |

## Session and request lifecycle

Use a provider with `restoring`, `signed-out`, `password-required`, `ready` and `unavailable` states. SecureStore retains only the signed token on native; web preview remains memory-only. A stored token is not a verified identity: `/auth/me` must succeed before any private match action or queued send. A restore network error needs retry/public browsing, not an assumed valid session and not silent token erasure.

Maintain a synchronous session generation/identity reference. Every private request and queue checks that generation; sign-out, token rotation, account/origin change and unmount cancel old work before state updates. `PASSWORD_CHANGE_REQUIRED` is a rotation gate, not a reason to throw away the usable token. `401` invalidates the session; `403 MATCH_NOT_ASSIGNED` removes access to that match while preserving its durable queue. Other `403` errors show permission-specific feedback.

On match blur, `AppState` background/inactive, sign-out or an invalid session, call `PointQueue.stop()` and abort UI detail/write requests. Restart only while focused, foreground and verified; reconcile server state/recent keys before a retry. A lifecycle abort is not proof that a write failed: reload before another finish/save/confirm attempt. Do not let background polling refresh idle indefinitely; background reads use the supported `x-kamito-background` flag.

## Pending and blocked operations

- Navigation back preserves the durable POINT queue and stops transport; explain pending count before leaving. Reopening the same account/origin/match restores it. Sign-out warns that unsent points stay on this device for that account, then clears identity/token and cancels all sends. Another user must never see or send them.
- Render queue blocks explicitly: `storage`, `session`, `owner`, `conflict`, `denied`, `invalid`, `finished`, `uncertain`, `queue-full`, `needs-set`, `decided` and `closed`. Show retry only where the queue supports it. Never turn a denied/conflicting/uncertain queue into fresh points by rebasing or changing keys.
- A destructive “discard pending actions” needs a second confirmation showing count and match. The server result remains visible so the user understands what will be retained. Do not offer discard as automatic error recovery.
- Finish/confirm/GAME save must be disabled while pending points exist, a batch sends, a conflict is unresolved, identity is unverified or the detail/current version is stale. Before either result mutation, refresh/reconcile, take a single-operation lock and abort stale parallel reads. Preserve unsaved GAME edits until the mutation is known successful.
- Held `MATCH_FINISHED` operations need “reload state” and, if permitted, “cancel finish”. Reloading after unfinish may release the original queued keys; do not provide a generic resend that bypasses the controller.
- Input mapping should use stable side 1/2 even if the visual layout changes. Point buttons and undo are disabled synchronously during a blocked state or sign-out; never infer authorization from a cached card's `canEnter` alone.

## Verification needed before closing dev M2

Exercise sign-in/rotation/expiry, GAME start-save-finish-confirm, POINT taps/undo/correction, dropped ACK/retry, offline persistence/reopen, account switch, unassigned match, conflict and foreground/blur cancellation. Assert no private writes after blur/background/sign-out, no stale edit overwrite, no duplicate point and no confirmation with a pending queue. Keep a phone/tablet preview check plus M1 public smoke. Installed Android/iPhone/iPad, screen-reader/large-font/deep-link and real-network acceptance remain separate open criteria.
