# P14 Client Playwright job in CI - implementation report

Status: implemented; actionlint pending (denied by permission classifier). Not committed.

Files: .github/workflows/ci.yml (+86, appended job `client-e2e`; 295 lines). Nothing else touched.
Job: per phase Architecture block verbatim (services pg17.11/redis8.2.11/mailpit v1.34.0, env, steps, failure-only artifact `client-e2e-report`, retention 7d, timeout 40). Same triggers as workflow (push main + PR). No continue-on-error, no retries flag. Minor: artifact step has `if-no-files-found: warn`.
Evidence: tester-261130-client-e2e-ci-equivalent.md -> 154 pass / 16 skip / 0 fail / 0 flaky, 297 s.
Checks: grep -c test:e2e =1; build-test vs client-e2e block diff matches only listed deltas.

Docs handoff (docs-manager): docs/deployment-guide.md §Playwright e2e (client): CI now runs `client-e2e` (chromium, workers=1, production-mode start/dist, CSP enforce, local storage); close open item 25; refresh the verified run counts (170 tests: 154/16/0, 297 s on 2026-11-30).
First real GitHub run: none yet (owner has not pushed).

Unresolved: (1) run actionlint (docker in WSL was denied); (2) PR vs main-only trigger question stays default (every PR).
