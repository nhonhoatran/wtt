# Code review: P13 backup/restore (worktree F:\wtt-wt\p13, base 3d2cbdb)

Score: **7.5/10**. It's safe to commit once I1 is fixed. I2 and I3 are strongly recommended and are small changes.

## Scope
- `scripts/db-dump-tools.mjs` (172 lines), `db-backup.mjs` (103), `db-restore.mjs` (89), `db-backup.test.mjs` (70), `db-restore.test.mjs` (76). Every file is under 200 lines.
- `package.json` gains `db:backup` and `db:restore`. `.gitignore` gains `/backups/`. `print-db-target.mjs` is untouched (it is only imported).
- Tests: `node --test scripts/db-backup.test.mjs scripts/db-restore.test.mjs` gives 15/15 pass. The full `scripts/**/*.test.mjs` gives 34 tests: 33 pass, 0 fail, 1 skipped. The skipped one is `scripts/admin-full-flow.test.mjs:191` "POSIX shutdown still stops an owned group after its tool parent exits" (`skip: process.platform === 'win32'`). It is old and unrelated to P13.
- Worktree status lists only the 7 expected paths. No dump or env artifacts are tracked.

## What is right (verified)
- **Commands:** every command is spawned with an argv array and no `shell`. `wsl.exe -e docker exec -i -e PGPASSWORD <c> <tool> ...` passes arguments straight through. All SQL goes over stdin, so no SQL is ever in argv.
- **Password:** it is never in argv. It reaches the child only through the env (`PGPASSWORD`, and `WSLENV=PGPASSWORD/u` when going through wsl). `docker exec -e PGPASSWORD` gives only the name, so the value is inherited. The password is masked in error messages. Manifests hold no secrets. A spawned test checks for it on both stdout and stderr.
- **SQL interpolation:** `--into` is checked against `^[a-z][a-z0-9_]{0,62}$` before any DB call (`db-restore.mjs:48`). Only after that check is it placed into `SELECT ... datname='..'`, `CREATE DATABASE ".."` and `DROP DATABASE ".."`. `countsSql` uses only constant identifiers.
- **Target guards:**
  - Backup exits 3 unless `confirmKey` matches exactly.
  - Restore requires a new name: not the source DB, not the URL DB, and not an existing DB. `CREATE DATABASE` fails if the name appears between the check and the create, and in that case `created` stays false, so nothing is dropped.
  - The typed confirmation must equal `host:port/<into>`. Without a TTY and without `--confirm-target`, restore refuses with exit 3.
  - `--drill` requires a name ending in `_restore_drill_test`. The drop runs in `finally` only when this run created the DB.
- **Retention:** file names come from `readdirSync(outDir)` and must match the anchored pattern `^<escaped db>-\d{8}-\d{6}\.dump$`. Only those files and their `.json` are deleted, so path traversal is impossible. `.partial`, other DBs and foreign files are covered by unit tests. The UTC stamp has a fixed width, so sorting by name sorts by time.
- **Partial failure in backup:** a failing pg_dump or `pg_restore --list` removes the `.partial`. The final name appears only after validation.
- **Snapshot:** the counts and migrations are read in the same exported REPEATABLE READ snapshot that `pg_dump --snapshot` uses, and the session stays open until pg_dump exits.
- **Windows paths:** the dump file is streamed over stdin, so no Windows path ever goes into WSL or the container.

## Critical
None.

## Important

**I1. Restore never checks the manifest's sha256 or bytes against the file.** (`db-restore.mjs:42-52`; `sha256` and `bytes` are not referenced anywhere in restore.)
- Scenario: a dump is truncated or bit-rotted after an off-site copy, or the `.dump` is paired with the wrong `.json`. Restore still runs `CREATE DATABASE` and streams the bad file.
- pg_restore custom format has no per-object checksums. The row-count check catches lost rows but not changed content.
- Fix: before the existence check, hash the file and refuse with exit 2 (before any DB call) when the size or hash differs. Use `createHash('sha256')` over `createReadStream(file)` and compare `statSync(file).size === manifest.bytes`. Add a spawned test that changes 1 byte of the fixture and expects exit 2 with "sha256" in stderr.
- In the same place, validate the manifest's shape: `database` is a string, `counts` is an object, `migrations` is an array, `sha256` is 64 hex characters. Today a `{}` manifest gets as far as `CREATE DATABASE` and a full restore, then throws inside `compareCounts(undefined)` at `db-restore.mjs:68`.

**I2. With an explicit `--container`, the confirmed target and the real connection come apart.** (`db-dump-tools.mjs:65-68`, `:162-164`)
- In docker mode, `connArgs` always connects to `127.0.0.1:5432` inside whatever container is named, while the guard confirmed `DATABASE_URL`'s `host:port/db`.
- Example: `DATABASE_URL=localhost:5433/kamito_tt_x_test --container <other-stack>-postgres-1` backs up, or creates a DB on, a different server than the one that was typed.
- For a remote host, the error text "remote host: pass --container" actively invites this mismatch.
- The port-lookup path is consistent. Only the override path is affected.
- Fix (either):
  - (a) when `--container` is given and the host is local, check that `docker ps --filter publish=<port> --filter name=^<c>$` returns it, and refuse otherwise;
  - (b) at minimum, print `connection: docker exec <c> -> 127.0.0.1:5432` next to the target line and change the remote-host message to "use --via local".
- Also validate the container name against `^[A-Za-z0-9][A-Za-z0-9_.-]*$`, so a value like `--privileged` cannot be read as a docker flag.

**I3. Session framing assumes LF and has no `-w`, which can hang local mode on Windows.** (`db-dump-tools.mjs:134`, `:118`, `:126`, `db-backup.mjs:16`, `db-restore.mjs:21`)
- The local runner is untested. The drill ran only through wsl docker, and no pg tools are installed locally.
- If native Windows psql writes `__END__\r\n`, `indexOf('__END__\n')` never matches and the backup waits forever. There is no timeout.
- `parseMigrations` would then compare `'t\r' === 't'` on the last column and miss rolled-back rows.
- Separately, with no `-w`/`--no-password`, a wrong or empty password with an interactive console makes psql, pg_dump or pg_restore prompt on CONIN$ in the middle of the run.
- Fix:
  - use the regex `/__END__\r?\n/` and `split(/\r?\n/)` in the parsers;
  - add `-w` to every psql, pg_dump and pg_restore call (it fails fast instead of prompting);
  - optionally add a query timeout of around 60 s;
  - add a unit test for `parseCounts` and `parseMigrations` with CRLF input.

## Minor
- **M1.** `db-restore.mjs:78-81`: when a non-drill restore fails after `CREATE DATABASE`, the half-restored DB is left with only a "restore failed" line. Print `database <into> was created and is incomplete; drop it: DROP DATABASE "<into>"`. Also, Ctrl+C kills the process before `finally` runs, so the drill DB is left behind. Its name is clear, but this should be documented in the runbook.
- **M2.** `db-restore.mjs:89`: exit 4 overwrites exit 1 when the drill drop also failed. The message is still printed. Consider keeping the worse exit code, or using a separate code.
- **M3.** `db-dump-tools.mjs:52`: `WSLENV` replaces the user's existing value. Append instead: `[process.env.WSLENV, 'PGPASSWORD/u'].filter(Boolean).join(':')`.
- **M4.** Retention is scoped by DB name only. Dumps from staging and prod databases that share a name, written to the same `--out-dir`, would rotate each other. Either put the host in the file name or say "one out-dir per server" in the runbook.
- **M5.** `db-backup.mjs:68-74`, `dumpFileName`: the DB name from `DATABASE_URL` is decoded and used in a path. `/..%2Fx` would write outside `out-dir`. The operator controls this and has to type it into the confirm key, so it is low risk. Still, refuse names that fail `^[A-Za-z0-9_-]+$`. Two backups in the same second share the `.partial` and final name. Orphaned `.partial` files left by a kill are never cleaned up.
- **M6.** `db-backup.mjs:90`: if retention fails (for example EPERM because Windows has the file locked), the run reports "backup failed", exits 1 and leaves a valid dump plus manifest. The result is safe but misleading. Consider printing the success line before running retention.
- **M7.** `db-backup.mjs:37`, `db-restore.mjs:26`: `pipeline(...).catch(() => {})` swallows read errors on the stream. The exit code still catches them, but the cause is lost. Add it to the error message.
- **M8.** Tests: `fixture()` leaves temp dirs behind (use `t.after` with `rmSync`). There is no test for `connArgs` (local vs container). The "into == source" test does not check the message.
- **M9.** The URL query string (`?sslmode=require`, `?schema=`) is dropped. Local pg_dump against a staging server that requires TLS falls back to libpq's `prefer` default, which normally still negotiates TLS. Document this, or pass `PGSSLMODE` through from the URL.

## Plan TODO check
Helpers and tests, runner, backup, restore, root scripts, `.gitignore`, the drill report and the runbook handoff are all done. The spec's restore requirements are met, except that sha256 is not used on restore (I1). The spec's Risk table relies on sha256 as a mitigation, so the restore side should check it.

## Unresolved questions
1. Is staging or prod Postgres containerized on the app host? If so, `--container` with a remote `DATABASE_URL` is a real workflow, and fix I2(a) needs a host-side check rather than a published-port check.
2. Will a local pg client (Windows or Linux) ever be used? If not, I3 drops to Minor, but `-w` is still worth adding.
