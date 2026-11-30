# P13 backup and restore — implementation report

Worktree F:\wtt-wt\p13 (branch w1/p13-backup-restore), not committed.

## Files
- New: `scripts/db-dump-tools.mjs` (172 lines), `scripts/db-backup.mjs` (103), `scripts/db-restore.mjs` (89), `scripts/db-backup.test.mjs` (70), `scripts/db-restore.test.mjs` (76)
- Modified: `package.json` (`db:backup`, `db:restore`), `.gitignore` (`/backups/`)

## Tests
- 15 new node:test tests (parseArgs, dumpFileName, expiredDumps, pgRunner wsl/docker/local, compareCounts, checkMigrations, restoreNameProblem, spawned guards: backup exit 3 + no password, bad --keep exit 2, restore missing manifest, --drill bad name, wrong typed confirm exit 3, into==source, no TTY). Scripts absent on HEAD so all fail before.
- `node --test "scripts/**/*.test.mjs"`: 34 tests, 33 pass, 0 fail (1 pre-existing skip). Full turbo `pnpm test` not run (only scripts glob).
- Drill: see `tester-261130-backup-restore-drill.md` (25 migrations + 16 tables equal, drill DB dropped, retention keep 1 ok).

## Design notes / deviations
- Runner: `build(tool,args)` + `env(pw)` instead of `command/prefixArgs`; same behavior. `wsl.exe -e docker` used when win32 and no `docker` on PATH.
- Inside container, connects to 127.0.0.1:5432 (trust/auth via PGPASSWORD); local mode uses URL host/port.
- Backup guard requires confirm for every target (not only non-`_test`), exit 3.
- Restore: DB existence check, `CREATE DATABASE`, `pg_restore --no-owner --no-privileges --exit-on-error` (stdin), verify, exit 4 on mismatch; drill drop `WITH (FORCE)` only if this run created it.
- Retention default 7 (validated), never deletes the file just written.
- pg_dump runs with `--snapshot` from a REPEATABLE READ READ ONLY psql session so counts equal the dump.
- Not implemented: unit test for "target DB already exists" (needs DB); tested manually by name guards only. `--container` auto-lookup by published port verified in the drill.

## Runbook text for docs-manager (deployment-guide §Sao lưu và khôi phục)
- Backup: `set -a; . <env>; set +a; pnpm db:backup --confirm-target host:port/db [--via local|docker] [--container name] [--out-dir backups] [--keep 7]` (or `BACKUP_CONFIRM_TARGET`). Output `<db>-YYYYMMDD-HHmmss.dump` (UTC, pg_dump -Fc) + `.dump.json` manifest (counts of 16 key tables, migration names, sha256, bytes; no secrets). Run before every `prisma migrate deploy` (release step 3).
- Retention: keep newest 7 per db (`--keep N`); only exact-pattern files of the same db are removed. Off-site copy and encryption (age/gpg, bucket) are OWNER tasks, not automated; dumps contain PII, `backups/` is gitignored, never put in CI artifacts.
- Restore: `pnpm db:restore --file <dump> --into <new_db> --confirm-target host:port/<new_db>` (or interactive typed prompt). Only a NEW database name (`^[a-z][a-z0-9_]{0,62}$`, not the source/URL db, must not exist); never overwrites. Needs CREATEDB: use the owner/migrate role URL. Exit 4 = verification mismatch.
- Point an app at a restored DB: change `DATABASE_URL` database name, restart api/worker; to replace the original, rename/swap databases manually by the owner after verifying.
- Staging drill: back up staging, `pnpm db:restore --drill --into <staging_db>_restore_drill_test ...` (drill names must end `_restore_drill_test`, DB dropped afterwards), check "verify ok".
- Dev (Windows+WSL docker, no pg tools): auto uses `wsl.exe -e docker exec -i` with the container resolved by published port; password only via env (WSLENV).

## Unresolved
- Off-site/encryption choice, RPO/schedule: owner.

**Status:** DONE
**Summary:** Backup/restore scripts, helpers, tests, root scripts and gitignore done; local drill passed with equal migrations and 16-table counts, drill DB dropped; retention keep 1 verified.
**Concerns/Blockers:** None blocking; full turbo `pnpm test` not run, only the scripts node:test glob.
