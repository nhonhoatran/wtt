---
date: 2026-12-12
role: project-manager
scope: mobile-app-plan-and-ci-follow-up
status: dependency-fix-verified-remote-ci-pending
branch: feat/mobile-dev-continuation
latest_remote_commit: aefe9523c23f209af11ce26a52f0d1a835f5d819
initial_ci_run: 48808890114
latest_ci_run: 48919519835
---

# VTTF mobile progress — 12/12/2026

The M1/M2 feature branch is pushed at `aefe9523`, with draft PR #1 open against `main`. Its initial remote CI run, [48808890114](https://github.com/nhonhoatran/wtt/actions/runs/48808890114), completed with five of seven jobs passing. `mobile-browser` and `build-test` failed; the other five jobs passed. The following commit `aefe9523` corrected both recorded causes and triggered [CI run `48919519835`](https://github.com/nhonhoatran/wtt/actions/runs/48919519835).

## CI findings and local correction

- `mobile-browser` received HTTP 503 from the public events route because the CI job omitted `API_FETCH_TIMEOUT_MS`, `PUBLIC_REVALIDATE_SECONDS`, and `MATCHDAY_REVALIDATE_SECONDS`. The runner now supplies test defaults (`5000`, `60`, `30`) while preserving explicit overrides.
- The API permission coverage test rejected `MobileAuthController.signIn`, which must be available before a staff session exists. The audit now permits only that exact mobile sign-in route and continues to reject any additional public mobile route.
- Focused local verification of the current worktree passed: contract tests **2/2**; permission, mobile-auth and mobile-umpire API tests **30/30** on the dedicated mobile test database/Redis. The retained tester report records the real-backend browser run at **1/1**, 16 UI steps, with cleanup verified. Independent review found no blocker.

The fixes for the two initial failures were pushed in `aefe9523`. The current dependency override and lockfile update remain uncommitted and unpushed; the open CI checklist remains open. The plan remains at **20/26** items (M1 7/10, M2 13/16). M3/M4, native-device checks, HTTPS staging and signed app distribution are not part of these CI fixes and remain open.

## Latest CI finding — `48919519835`

The latest run uses branch SHA `aefe9523c23f209af11ce26a52f0d1a835f5d819`. At the most recent poll it was still in progress: `mobile-browser`, Docker, secret-scan, client E2E, and admin full-flow mobile had passed; `build-test` had failed; admin full-flow desktop was still running. The run has no final overall conclusion yet.

`build-test` failed at the high-severity audit for **GHSA-2756-j7rr-9464**, reached through `unzipper` versions up to `0.12.4` used by the ExcelJS reader. The current uncommitted dependency diff changes the scoped `exceljs>unzipper` override and lockfile to patched `0.12.5`. Local `pnpm audit --audit-level high` passes with **1 low and 4 moderate** findings remaining. The worker ExcelJS reader tests pass **4/4**; independent review approved the scoped change.

The workspace/lockfile diff has not been committed or pushed, so CI on the patched dependency resolution remains pending. Keep the CI checklist open and the plan at **20/26** (M1 7/10, M2 13/16). M3/M4, native-device checks, HTTPS staging and signed app distribution remain separate open work.

Next: commit and push the reviewed dependency correction, then check a new run through completion. Do not use the green web baseline CI as evidence for the mobile source branch.
