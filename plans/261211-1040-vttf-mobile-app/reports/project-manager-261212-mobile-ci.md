---
date: 2026-12-12
role: project-manager
scope: mobile-app-plan-and-ci-follow-up
status: local-fixes-verified-remote-ci-rerun-pending
branch: feat/mobile-dev-continuation
remote_commit: 63291803c7decaa895984081c95667afd3eb5a9e
ci_run: 48808890114
---

# VTTF mobile progress — 12/12/2026

The M1/M2 feature branch is pushed at `63291803`, with draft PR #1 open against `main`. Its first remote CI run, [48808890114](https://github.com/nhonhoatran/wtt/actions/runs/48808890114), completed with five of seven jobs passing. `mobile-browser` and `build-test` failed; the other five jobs passed.

## CI findings and local correction

- `mobile-browser` received HTTP 503 from the public events route because the CI job omitted `API_FETCH_TIMEOUT_MS`, `PUBLIC_REVALIDATE_SECONDS`, and `MATCHDAY_REVALIDATE_SECONDS`. The runner now supplies test defaults (`5000`, `60`, `30`) while preserving explicit overrides.
- The API permission coverage test rejected `MobileAuthController.signIn`, which must be available before a staff session exists. The audit now permits only that exact mobile sign-in route and continues to reject any additional public mobile route.
- Focused local verification of the current worktree passed: contract tests **2/2**; permission, mobile-auth and mobile-umpire API tests **30/30** on the dedicated mobile test database/Redis. The retained tester report records the real-backend browser run at **1/1**, 16 UI steps, with cleanup verified. Independent review found no blocker.

The corrective source and related reports are still uncommitted and unpushed. The remote branch remains at `63291803`, so the remote rerun is pending; the open CI checklist remains open. The plan remains at **20/26** checklist items (M1 7/10, M2 13/16). M3/M4, native-device checks, HTTPS staging and signed app distribution are not part of these CI fixes and remain open.

Next: commit and push the reviewed correction, then evaluate CI on the new SHA. Do not use the green web baseline CI as evidence for the mobile source branch.
