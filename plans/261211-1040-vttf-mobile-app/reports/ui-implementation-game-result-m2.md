# M2 GAME editor and result controls

2026-12-11. Implemented only scoped GAME/result files; root owns session, navigation, assigned list and POINT integration. No commit/deploy or database changes in this subtask.

## Behavior

- `GameEditor({ match, disabled, onSaved, onDirty })` shows explicit start for a scheduled GAME match, versioned score save, add/remove game rows, numeric side-labelled inputs and Vietnamese/English feedback. Uses the existing shared score validator. Only a LIVE, ready, assigned/authorized, verified match can be edited.
- Drafts keep their original server version and rows while the server polls or an operation fails. Changed server snapshots disable saves until an explicit reload/discard confirmation; uncertain mutation responses require that reload too. An older parent snapshot cannot replace a newly acknowledged save. `onDirty` stays true during own writes, uncertain responses and outstanding server updates. Expo Router removal prevention provides a discard/stay prompt; modals are shown only when focused with a verified session.
- `ResultActions({ match, games, disabled, onSaved, allowUnfinish? })` separates end-of-play finish from a result review modal and explicit confirmation. Supports NORMAL and RETIRED with an explicit winner, requires finished play and `matches.confirm`, validates the result through the shared engine, and leaves OFFICIAL/tie matches read-only. Optional `allowUnfinish` permits cancellation of finish for held POINT actions; all session, assignment, permission and fresh-state checks still apply.
- Both use one scoped controller/match mutation lock. Requests abort on blur and reject session-generation changes. They re-read match detail and compare version, game scores, format, sides, access and finish status before mutation. Confirmation also requires the review to match visible authoritative games. No mutation automatically retries after an ambiguous result; reloading only reads state.

## Validation

- `pnpm --filter @kamito/mobile exec vitest run src/features/umpire/game-state.test.ts`: **10/10 pass**.
- `pnpm --filter @kamito/mobile lint`: **pass**.
- `pnpm --filter @kamito/mobile typecheck`: **pass**.
- Final combined mobile suite: **86/86 pass, 9 files**; export Web/iOS/Android passes. Integration evidence is separate: [fixture UI](tester-debugger-m2-dev.md) **16/16**, [real API/browser](tester-api-m2-dev.md) **1/1 integration/16 UI steps**, 0 page error.

The 10 focused tests cover draft survival under changed polls, acknowledged-version regression, uncertain-write reload, exact return to clean, malformed numeric input, shared game/progress rules, stable review snapshots, separate finish/confirm gates, retirement with partial scores, and read-only/not-ready/unauthorized gating. Browser interaction and actual installed device acceptance remain to be recorded by the integration/test roles.
