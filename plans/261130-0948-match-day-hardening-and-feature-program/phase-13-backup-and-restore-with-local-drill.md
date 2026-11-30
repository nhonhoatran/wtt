# Phase 13 — Backup and restore with local drill (Group E)

**Status: completed (6e8eb5c)** · reports: `fullstack-developer-261130-p13-backup-restore.md`, `tester-261130-backup-restore-drill.md`, `code-reviewer-261130-p13-backup-restore.md` (7.5/10)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-13-backup-and-restore-with-local-drill.md`
Blocked by: group D done. Parallel with P14 (no shared files; both may use the `_test` DB — counts stay exact thanks to the exported snapshot below).
<!-- Updated: Validation Session 1 - retention 7 local dumps; off-site copy and encryption documented as owner tasks in the runbook (lead) -->

## Context Links
- `docs/deployment-guide.md` §Sao lưu và khôi phục (status "chưa chốt"), §Quy trình phát hành step 3 (`pg_dump` before migrate), §Cổng xác nhận target
- `scripts/print-db-target.mjs` (`describeDbTarget`, `isTargetConfirmed`) + test pattern `scripts/print-db-target.test.mjs`; root `test` already runs `node --test "scripts/**/*.test.mjs"`
- Dev stack facts (2026-11-30): no `pg_dump`/`psql`/`docker` on the Windows PATH nor inside WSL; Docker runs in WSL2 (`wsl.exe -e docker …` works from Git Bash); running project is `wtt-debt-261127` (not the file's `name: kamito-tt-dev`), container `wtt-debt-261127-postgres-1` publishes `127.0.0.1:5433`; image `postgres:17.11-alpine3.23` ships `pg_dump`/`pg_restore`/`psql` 17.11.

## Overview
Priority P1 (gate before real data) · pending · effort M (~1 d). Two Node scripts (no new dependency) + pure helpers + unit tests + root scripts + a recorded local drill. Runbook text goes to docs-manager.

## Key Insights
- No Node Postgres driver at the root (`pg` is only transitive) → all SQL goes through `psql` run by the same runner as `pg_dump` (local binary or the container).
- Container lookup must not hardcode the compose project: resolve by the published port of `DATABASE_URL` when its host is `localhost`/`127.0.0.1` (`docker ps --filter publish=<port> --format {{.Names}}`, exactly one) or take `--container`.
- Password never on argv: child env `PGPASSWORD`; `docker exec -e PGPASSWORD` (name only = inherit); through `wsl.exe` add `WSLENV=PGPASSWORD/u`.
- Exact counts under concurrent writers: a psql session opens `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SELECT pg_export_snapshot();`, takes counts + `_prisma_migrations` in that snapshot, and `pg_dump --snapshot=<id>` dumps the same snapshot; commit after pg_dump exits.

## Requirements
- Backup: target guard (`--confirm-target host:port/db` or `BACKUP_CONFIRM_TARGET`, must equal the URL target, exit 3 otherwise, password never printed); `pg_dump -Fc` to `<out-dir>/<db>-<YYYYMMDD-HHmmss>.dump` (`.partial` until done), manifest `<file>.json` `{ database, host, port, takenAt, bytes, sha256, counts, migrations }`; `pg_restore --list` validation; retention `--keep N` (default 7) deletes only older files of the same db matching the exact name pattern (+ their manifests); `--via local|docker` (auto: local when `pg_dump` is on PATH); default `--out-dir backups` (gitignored).
- Restore: only into a **new** database (`--into`, `^[a-z][a-z0-9_]{0,62}$`, ≠ source db, ≠ URL db, must not exist); typed confirmation of `host:port/<into>` (interactive TTY prompt, or `--confirm-target` exact); `CREATE DATABASE`, `pg_restore --no-owner --no-privileges --exit-on-error`; verify every `_prisma_migrations` row finished, none rolled back, names equal the manifest; key-table counts equal the manifest; exit 4 on mismatch. `--drill` only for names ending `_restore_drill_test`: drops the DB in `finally`, and only if this run created it.
- NF: Node ≥ 24, ESM `.mjs`, each file < 200 lines, logs target with password hidden, no secrets in manifests.

## Architecture
```js
// scripts/db-dump-tools.mjs (pure parts exported for tests)
export const KEY_TABLES = ['AppSetting','User','AuditLog','Event','SubEvent','Player','Entry','Draw','Match','Game','GroupStanding','RankingSnapshot','MediaAsset','PublicUser','PlayerClaim','Registration'];
export function parseArgs(argv, spec);                 // --flag value / --flag; unknown flag → error
export function dumpFileName(db, date);               // `${db}-${YYYYMMDD-HHmmss}.dump` (UTC)
export function expiredDumps(fileNames, db, keep);    // exact-pattern match only, newest kept
export function pgRunner({ via, container, platform, hasDocker }); // → { command, prefixArgs, env(password) } for pg_dump/psql/pg_restore
export function compareCounts(expected, actual);      // → [{ table, expected, actual }] mismatches
export function checkMigrations(rows, expectedNames); // → problems[]
export function restoreNameProblem(into, sourceDb, urlDb, drill); // → string | null
```
`db-backup.mjs` and `db-restore.mjs` import these and `describeDbTarget`/`isTargetConfirmed` from `print-db-target.mjs` (unchanged). psql runs `-X -q -A -t -v ON_ERROR_STOP=1`; each query ends with `\echo __END__` so the session reader knows where output stops.

## Related Code Files
- Create: `scripts/db-dump-tools.mjs`, `scripts/db-backup.mjs`, `scripts/db-restore.mjs`, `scripts/db-backup.test.mjs`, `scripts/db-restore.test.mjs`
- Modify: root `package.json` (`"db:backup": "node scripts/db-backup.mjs"`, `"db:restore": "node scripts/db-restore.mjs"`), `.gitignore` (`/backups/`)
- Must not touch: `scripts/print-db-target.mjs` (import only), `docs/**` (runbook text goes in the phase report for docs-manager), `.github/**` (P14), `.env`, `test-results/**/test.env`.

## Implementation Steps
1. Pure helpers + unit tests first (red).
2. Runner: resolve `via`; for docker resolve the container (`--container` or published-port lookup); build argv without secrets; child env carries `PGPASSWORD` (+ `WSLENV`).
3. Backup flow: guard → snapshot session → counts/migrations → `pg_dump --snapshot` stream to `.partial` (hash while writing) → commit → `pg_restore --list` from the file via stdin → rename → manifest → retention → print summary.
4. Restore flow: read manifest → name checks → existence check → typed confirmation → create → restore (stdin) → verify → report; `--drill` drop in `finally`.
5. Root scripts, `.gitignore`.
6. Drill on the `_test` DB (Checks), save evidence to `plans/reports/tester-261130-backup-restore-drill.md` (target lines, sizes, counts table, durations, drop confirmation). Hand runbook content (commands, retention, new-DB rule, how to point an app at a restored DB, staging drill steps) to docs-manager.

## Tests
- Unit (node --test, no DB/docker): `parseArgs` errors; `dumpFileName`; `expiredDumps` keeps newest N and never matches `other_db-*.dump`, `*.dump.partial` or foreign files; `pgRunner` (win32 without docker → `wsl.exe -e docker exec -i -e PGPASSWORD …`, no password in argv, `WSLENV` set); `compareCounts`; `checkMigrations` (unfinished, rolled back, missing, extra); `restoreNameProblem` (existing-name pattern, same as source, uppercase, non-drill name with `--drill`).
- Spawned-script guards (like `print-db-target.test.mjs`): backup with mismatching target → exit 3, output has no password; restore without manifest → non-zero; restore `--drill` with a non-drill name → refused before any DB call.
- All new tests **fail on HEAD** (scripts absent).
- Drill (real Postgres in the dev container, recorded, not part of `pnpm test`): backup `_test` → restore `--drill` into `kamito_tt_phase12_restore_drill_test` → counts and migrations equal → DB dropped → `psql -l` shows it gone.

## Checks
```bash
cd /f/wtt && node --test scripts/db-backup.test.mjs scripts/db-restore.test.mjs scripts/print-db-target.test.mjs
set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target                              # localhost:5433/kamito_tt_phase12_test
pnpm db:backup --confirm-target localhost:5433/kamito_tt_phase12_test --via docker --out-dir test-results/backup-drill --keep 3
pnpm db:restore --file test-results/backup-drill/<file>.dump --into kamito_tt_phase12_restore_drill_test --drill --confirm-target localhost:5433/kamito_tt_phase12_restore_drill_test
git status --short   # only the 5 new scripts, package.json, .gitignore
```

## Todo List
- [x] Helpers + unit tests
- [x] Runner (local / docker / wsl docker)
- [x] Backup (snapshot, manifest, validation, retention)
- [x] Restore (new DB only, typed confirm, verify, drill drop)
- [x] Root scripts, .gitignore, drill report, runbook handoff

Sync notes: drill passed (25/25 migrations, 16/16 table counts, drill DB dropped). Reviewer I1 (sha256 on restore) is fixed in code. Open reviewer items for before any staging use: M1 (half-restored DB message), M3 (WSLENV overwrite), M4 (retention is per DB name, use one out-dir per server), M9 (URL sslmode dropped). Off-site copy and encryption are owner actions.

## Success Criteria
Unit tests green in `pnpm test`; drill report shows equal counts for 16 tables and every repo migration (25 at planning time), drill DB dropped, `.env`/test env untouched; a second backup with `--keep 1` leaves exactly one dump + manifest.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Restore into the wrong DB | L×H | New name only, existence check, typed `host:port/db`, never `DROP` except own drill DB |
| Binary stream corrupted through `wsl.exe` pipes | L×H | `pg_restore --list` right after backup + sha256 in manifest + drill; fallback `docker cp` documented if it fails |
| Retention deletes foreign files | L×H | Exact `<db>-YYYYMMDD-HHmmss.dump` pattern, unit tested |
| Missing CREATEDB on staging/prod role | M×M | Clear error; runbook says use the migrate/owner role URL for restores |

## Security Considerations
Dumps contain PII → `backups/` gitignored, stored where the infra owner decides (open), never in CI artifacts. Password only in child env; manifests hold counts and names, no data.

## Next Steps
Infra owner picks storage/RPO/schedule (deployment guide item 5); staging drill per launch gate. Rollback: delete the scripts; nothing else depends on them.

## Unresolved questions
1. Off-site copy/encryption of dumps (age/gpg, S3 bucket) — owner decision; not in this phase.
2. Default retention 7 — confirm.
