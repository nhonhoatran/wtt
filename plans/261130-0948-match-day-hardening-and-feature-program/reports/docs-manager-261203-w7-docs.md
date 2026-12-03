# docs-manager: W7 team events docs (2026-12-03)

Scope: phases 31a, 31b, 32a, 32b, 33a, 34a, 34b on `main` (HEAD `57a9738`). 33b not documented; placeholder lines left.
Sources: plan Session 6, phase files 31a/32b/34a, review reports (Lead follow-up sections), commit diffs, current code. No tests run, no validate-docs.cjs, no commit.

## Files changed
- `docs/architecture-data-and-media.md` (427 lines): migration list items 31 (W6, was missing) and 32 (W7); `teams.prisma`; `Discipline.competitorKind` TEAM + `DISCIPLINE_IN_USE`; `SubEvent.teamFormat`; new "Migration W7" section: tables, CHECKs, presets, seed, "Thứ tự khóa W7" (sub-event -> entry -> match), deploy notes, "Rollback W7" with step 0 + step 1 SQL copied from the migration comment.
- `docs/match-results.md` (461): routes `PUT lineup`, `PUT rubbers/:number`; new "Trận đồng đội (W7)" section (line-ups, rubbers, tie decision, guards on old routes, reopen, schedule/sheets/standings, v1 limits); 8 error codes; tag note; lock note; 33b placeholder.
- `docs/architecture-players-and-imports.md` (244): Competitor TEAM; lock order note; new "Nội dung đồng đội (W7)" section (sub-event rules, 5 team routes with tags, roster errors, slug, re-confirm, cleanup, merge, admin UI: entries tab, roster dialog, rename, read-only roster, audit labels); 33b placeholder.
- `docs/public-site.md` (784): header line, contents, route row, section "Đội và trận đồng đội (W7, P34b)" (team names, tie page, line-ups only once started + client guard, team page, standings, tags `event`+`schedule`, `team.update`, W8 list).
- `docs/cache-revalidation.md` (266): `team.update` row, team routes in route tables, lineup/rubber routes, team page tag note.
- `docs/scheduling.md` (393): fingerprint v4; "Trận đồng đội (W7)" (duration x rubbers, roster conflicts, sheet `rubbers`).
- `docs/project-changelog.md` (678): W7 entry.
- `docs/development-roadmap.md` (197): W7 progress line (7/8 phases, 33b in progress), item 13 open work, "Thể thức" gap row; split a glued bullet in item 12.
- `docs/system-architecture.md`: one contents link.
- `plans/.../ui-consistency-checklist-w7.md`: T11 and (L) values line corrected: bundle copies are group-standings, bracket-cell, match-table; match-scoreboard `.seed` is a different bundle; tie module is the fourth copy (verified in CSS).

## Open items
- 33b admin tie drawer: replace the two placeholders (match-results.md, architecture-players-and-imports.md) and note the print page rubber rows (scheduling.md says they render with 33b).
- W7 gate not run: rollback rehearsal on a separate `_test` DB, full regression, the desk-driven refresh spec (34b I2b). Docs say "chưa chạy".
- Docs say minPlayers is a hint only (API enforces only max); confirm that is intended.
- 31b M5 (format change leaving rosters above the new max) is listed as fixed in the follow-up summary but not verified in code; not documented.

**Status:** DONE
