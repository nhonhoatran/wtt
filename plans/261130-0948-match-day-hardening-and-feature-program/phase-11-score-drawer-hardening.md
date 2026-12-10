# Phase 11 — Score drawer hardening (Group D)

**Status: completed (1a538fb); release follow-up 2026-12-10: focus candidate committed `8e9add55`, final review approved 9.5/10; full admin browser suite and next release HEAD CI pending** · reports: `fullstack-developer-261130-p11-score-drawer.md`, `code-reviewer-261130-p11-score-drawer.md` (re-review 8.5/10), `ui-verify-261130-p11-score-drawer.md`

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-11-score-drawer-hardening.md`
Blocked by: P04 (hook, re-login, timeout), P07 (match write runner), P05 (edited `results-match-columns.tsx`, `match-drawer-header.tsx`). Parallel with P10, P12.
<!-- Updated: Validation Session 1 - user approved Q2 extractions and P1-P3: conditional steps are now required; unfinished-game copy "Sẽ gửi: 11–5, 7–3 (dang dở)" per checklist (lead) -->

## Context Links
- Audit F01, F06, F10, F03 (drawer); checklist `ui-consistency-checklist.md` §a1 (row Start), §a2, Q2/Q3, proposals P1-P3
- `apps/admin/src/pages/results/*` (drawer body 157 lines, `use-match-actions.ts:33-71`, `match-action-bar.tsx:41-68`, `match-abandon-modal.tsx`, `amend-scores-modal.tsx:39,66`, `score-draft.ts:46-50`)
- API `apps/api/src/modules/match-results/{match-progress.service.ts:36-54, match-result.service.ts:14-18}`, lifecycle `docs/match-results.md:40-47`

## Overview
Priority P1 · pending · effort L (~2.5 d). Typed scores survive lost responses, idle logouts, reloads and other devices; Start is the primary step and the first saved game starts the match; walkover/retired and operator-correction dead ends fixed. QR on sheets stays in W3 P21 (no new dependency).

## Key Insights
- `save-progress` is LIVE-only today; the first game cannot start a match. `assertReady` is module-private in `match-result.service.ts` → move it to `match-snapshot.ts` (next to `assertResultEditable`).
- Existing e2e "refuses save-progress on a match that is not live" sends `games: []` → stays valid (empty games on SCHEDULED still 409).
- `MatchDrawerBody` is keyed by match id, so a refetch changes `detail` under a kept draft; `dirty` compares with the *new* copy → a clean draft looks dirty after another device saves. Track the copy the draft came from (`base`).
- Same tags for `match.start` and `match.saveProgress` (`revalidation/cache-tags.ts:119-121`) → auto-start needs no tag change; W3 P16 must keep saveProgress ⊇ start when narrowing.
- `useConfirmAction` has no cancel hook (`components/confirm-action-button.tsx:73-87`) → add optional `onCancel`.

## Requirements
- F (API): `save-progress` on SCHEDULED with ≥ 1 game → checks `assertReady`, sets LIVE + `startedAt`, saves games, audits `match.start` (`after.via: 'saveProgress'`) then `match.saveProgress`, one version bump. Empty games on SCHEDULED → 409 `MATCH_STATE_INVALID` (unchanged). Confirm from SCHEDULED unchanged (walkover, paper back-entry).
- F (drawer): stored draft per match (`version` inside, restore only when it equals the server version, 24 h expiry); restore prompt; reconcile after TIMEOUT / NETWORK_ERROR / 409 `MATCH_VERSION_CONFLICT`; auto save-progress when the user leaves a completed game (SCHEDULED or LIVE, `matches.update`); refetch on focus/visibility; dirty draft never overwritten, banner instead; abandon modal shows its own error and the games it sends; partial last game is a notice, not an error; operators without `matches.reopen` get "Báo quản trị viên…" + copyable link; row "Bắt đầu".
- NF: files < 200 lines; follow ui-consistency §a1/§a2 before UI, `ui-consistency:verifying` after.

## Architecture
Contracts used (from P04, copied): `useApiMutation<V, D>({ call, successText, invalidate, stepUp: boolean | (v) => boolean, toastErrors, messages, reconcile: (v, p) => Promise<D | undefined>, onSuccess }) → { run(v): Promise<D | null>, busy, problem: ApiProblem | null, clearProblem }`; `ApiProblem { kind: 'offline'|'timeout'|'signed-out'|'conflict'|'invalid'|'error'; code; text; error }`; `apiFetch(path, { method, body, timeoutMs, signal, background })`; `MATCH_DAY_WRITE_TIMEOUT_MS = 20_000`. Reconciled success toasts 'Đã lưu' (hook).
```ts
// match-write-reconcile.ts (pure)
export function writeLanded(action: MatchAction, body: { expectedVersion: number; games?: GameScore[]; resultType?: MatchResultType; winnerSide?: 1 | 2 }, fresh: MatchDetail): boolean;
// fresh.version > expectedVersion AND: start → LIVE · save-progress → LIVE + same games · confirm → OFFICIAL + same resultType/games (+ winnerSide if sent)
// amend-scores → OFFICIAL + same games · un-start → SCHEDULED + no games · reopen → LIVE
// match-draft-storage.ts (pure; Storage injected, try/catch → no-op when blocked)
key = `kamito.admin.results.draft.${matchId}`; { version: number; games: GameDraft[]; savedAt: number }; read drops malformed or > 24 h
```
- `use-match-actions.ts`: one `useApiMutation` over `{ action, body }`, `toastErrors:false`, `stepUp: (v) => v.action === 'reopen'`, `reconcile` = fetch detail (`queryClient.fetchQuery`, `staleTime: 0`) + `writeLanded`; `onLanded(detail)` callback runs before `setQueryData`; maps `ApiProblem` → today's `MatchProblem` (keeps `preview`, `issues`). Same public API as today.
- Drawer body: `base` = server copy the draft belongs to; render and `expectedVersion` from `base`. New `detail` with higher version: clean draft → take it silently; dirty → warning banner. Own writes set `base` via `onLanded`.
- `use-stored-score-draft.ts` (checklist Q2): restore prompt through `useConfirmAction` (title 'Khôi phục tỷ số đang nhập?', content 'Tỷ số đã nhập trên máy này: 11–5, 7–3.', ok 'Khôi phục', cancel drops it); older version → dropped; persist while dirty; `clear()` on success paths and on "Bỏ và đóng"/"Bỏ và chuyển trận".
- `use-auto-save-progress.ts`: `GameScoreInputs` gets `onGameDone(number)`; if that game is complete and valid and the entered games differ from `base.games` → `saveProgress(base.version, entered)`; one in flight, re-check after it lands. Success toast is today's 'Đã lưu tạm'.

## Related Code Files
- Modify (admin): `pages/results/{use-match-actions.ts, match-drawer-body.tsx, match-score-drawer.tsx, match-action-bar.tsx, match-abandon-modal.tsx, amend-scores-modal.tsx, score-draft.ts, game-score-inputs.tsx, results-match-columns.tsx, match-types.ts}`, `components/confirm-action-button.tsx` (`onCancel?`), `test/score-draft-messages.test.mjs`
- Conditional (proposals): P1 `match-versus-panel.tsx`, `match-winner-box.tsx` + the files above (tokens); P2 `match-problem-alert.tsx` (`size="small"`); P3 `results-match-columns.tsx` adds `onOpen?` (P10 passes it).
- Create (admin): `pages/results/{match-start-button.tsx, use-stored-score-draft.ts, match-draft-storage.ts, match-write-reconcile.ts, use-auto-save-progress.ts, match-remote-change-alert.tsx}`, `test/{match-write-reconcile,match-draft-storage}.test.mjs`, `test/browser/score-drawer-hardening.browser.mjs`
- Modify (API): `match-results/{match-progress.service.ts, match-snapshot.ts, match-result.service.ts (import only)}`; create `apps/api/test/match-progress-auto-start.e2e-spec.ts`
- Must not touch: `results-workspace.tsx`, `use-results-list.ts`, `match-slot-order.ts`, `match-navigation.ts`, `results-filters.tsx` (P10); `match-write-runner.ts` (P07); P04 `api/**`; `pages/dashboard/**` (P12; `resultsLink` is imported, not edited).

## Implementation Steps
1. API: move `assertReady`; auto-start branch; e2e spec.
2. Pure helpers + unit tests (reconcile, storage, score-draft notice + `gamesSummary`).
3. `use-match-actions.ts` on the hook; `onLanded`.
4. Body: `base`, banner (`Alert type="warning" showIcon` 'Trận đã đổi trên máy khác' / 'Bấm Tải lại để xem bản đã lưu; tỷ số đang nhập sẽ bị thay.' + `<Button size="small">Tải lại</Button>`, hidden while the conflict alert shows); stored draft; auto-save; problem alert only when `dialog === null`.
5. Drawer: detail query `refetchOnWindowFocus: true`, refetches `background: true` (first load not), discard guard clears storage.
6. Action bar SCHEDULED: "Bắt đầu" = the bar's single `type="primary"`, last in the right group, `loading` while busy; "Xác nhận kết quả" default before it, keeps its reason; left-group Start removed; LIVE/OFFICIAL unchanged.
7. Abandon: `problem` prop → `MatchProblemAlert` first in body; RETIRED/DQ line 'Sẽ gửi: 11–5, 7–3 (dang dở)'; none typed → today's sentence; stays open on failure.
8. Inputs: last unfinished game → warning status + `Typography.Text type="warning"` 'Ván {n} chưa xong. Nếu trận dừng giữa chừng, chọn "Trận không đấu đủ…".' (new copy, verify); confirm still blocked.
9. Amend, `!canReopen`: replace "Mở lại" action and the '— dùng Mở lại' tail with `Alert type="info" showIcon` 'Báo quản trị viên mở lại trận #N' + `Typography.Text copyable` (tooltips 'Sao chép'/'Đã sao chép') of `new URL(resultsLink(…), location.origin)`.
10. Row: `match-start-button.tsx` `<Button size="small">Bắt đầu</Button>` (gate `matches.update`, SCHEDULED, `ready`; `stopPropagation` on click and keydown; toast errors; invalidate list + detail); last column 'Thao tác' on sm+, last item of the xs summary cell.
11. Conditional P1/P2/P3 only with the user's yes; then ui-consistency verifying at 390 and 1440.

## Tests
- API e2e (real Postgres/Redis) `match-progress-auto-start.e2e-spec.ts`: SCHEDULED + 1 game → 200 LIVE, `startedAt`, version+1, audits `match.start` (via saveProgress) + `match.saveProgress` — **fails on HEAD**; `[]` → 409; not-ready match → 409 `MATCH_NOT_READY`; confirm walkover from SCHEDULED → 200. Existing `match-amend-and-progress`, `match-concurrency` green.
- Unit (node --test): `writeLanded` per action incl. version not advanced, games differ, winner differs; storage version/expiry/malformed/blocked; partial last game → notice not error, `gamesSummary` with 'dang dở' — **fail on HEAD**.
- Browser (`score-drawer-hardening.browser.mjs`, `/results?event=&match=`, Playwright routes, `page.clock`, 390 + 1440), each **fails on HEAD**: SCHEDULED bar has one primary "Bắt đầu"; leaving game 1 sends save-progress; confirm hangs 21 s → TIMEOUT → GET shows landed → toast 'Đã lưu'; reload → restore prompt → values back; focus refetch with newer version: dirty → banner, clean → silent update; abandon failure inside the modal; operator amend winner change → info Alert + copy; row "Bắt đầu" posts start without opening the drawer.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/match-progress-auto-start.e2e-spec.ts test/match-amend-and-progress.e2e-spec.ts test/match-concurrency.e2e-spec.ts test/match-results.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
node --test --test-concurrency=1 apps/admin/test/browser/score-drawer-hardening.browser.mjs
```
(Dev worker stopped; `NODE_ENV=test`.)

## Todo List
- [x] API auto-start + e2e
- [x] Pure helpers + unit tests
- [x] Hook migration, base tracking, banner, restore, auto-save
- [x] Bar, abandon, notice, amend, row Start
- [ ] Browser suite; ui-consistency verifying; conditional P1-P3 — NOT closed: browser suite green (score-drawer-hardening in 111/111), but ui-verify was code-read only (no render, `test-results/score-drawer-hardening/` empty); P1-P3 calibration not run.

Sync note: reviewer must-fix I1, I2, R1 are fixed in code (Enter-submit busy guard; resend on lost response; confirm uses version captured at open, `match-drawer-body.tsx:94`). No report records the re-review pass. M1 (drafts not cleared on logout) open, candidate for W8, not yet in the plan.md row.

## Success Criteria
No typed score lost on timeout, 401, reload or Back-then-reopen; no false "người khác" after a lost response; Start is the only primary in SCHEDULED; marked tests fail on `206ec6b`; all files < 200 lines.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Auto-save races typing → self 409 | M×M | One request in flight, uses `base.version`, 409 reconciles |
| Reconcile reads before a slow commit lands → "not saved" | M×L | Retry → 409 → reconcile → 'Đã lưu'; never resend blindly |
| Stored draft restored onto the wrong match/version | L×H | Key by match id, version must match, 24 h expiry |
| Auto-start surprises a back-entry operator | L×M | Status shown in header; un-start stays available |

## Security Considerations
Stored draft = scores only (no names/PII) in the operator's own browser; cleared on success. Copied link is an admin-auth URL. Server re-checks permissions and readiness.

## Next Steps
W3 P22 (phone entry, conflict panel) builds on `base`/banner; P16 keeps saveProgress tags ⊇ start. Docs (after D): match-results lifecycle `SCHEDULED ──save-progress (≥1 ván)──> LIVE`, drawer behaviour. Rollback: revert; API change is additive.

## Release follow-up — 2026-12-10

[CI 48498637257](https://github.com/nhonhoatran/wtt/actions/runs/48498637257) on `6ec619ac` finished with five of six jobs passing. The desktop full-flow itself passed; the following admin browser step passed 428/429 cases and failed the 1440 px operator-amend escalation case. The missing warning came from a changed input value, not an authorization defect: the shared grid's delayed 80 ms initial focus moved from the second score cell back to the first between selection and insertion.

The unchanged-source diagnostic reproduced that focus change at 390 and 1440 px. Candidate `8e9add55` in P22's shared `game-score-inputs.tsx` preserves an active element already inside its own score grid while retaining initial autofocus otherwise. New clock-controlled regression: 2/2 failed on the baseline, then the original escalation and new regression passed 4/4 on the candidate at both widths, without retries. Admin lint/typecheck/build exited 0. Evidence: `test-results/ci-fixes-261210/admin-reopen/{autofocus-baseline.json,regression-base-red-evidence.json,green-focused.log,green-source-start.json}`. The two current source files match the recorded candidate hashes; [final review](../261204-1108-vttf-boss-feedback-priorities/reports/code-reviewer-261210-admin-focus-ci.md) approves 9.5/10 with no blocker for normal commit/push. Full browser and next release HEAD CI remain separate pending gates.

At this snapshot `pnpm test:admin-browser` is still running; no full-suite or candidate CI pass is claimed. The compound browser/UI-verification checklist item above stays open because its visual/calibration requirements are broader than this regression. P11/P22 own the follow-up; no permission, API, schema or scoring-rule change is included.

## Unresolved questions
1. Copy for the partial-game notice (step 8) — not in the checklist yet.
2. P1/P2/P3 answers (P3 needs the same answer in P10).
