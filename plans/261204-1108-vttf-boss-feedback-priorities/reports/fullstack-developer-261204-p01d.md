# P01d group size cap 20 - report
Branch v1/p01d (worktree F:/wtt-wt/v1-p01d). Engine MAX_GROUP_SIZE + 2 guards, DTO max + GROUP_TOO_LARGE rule, setting max 20, admin input max + mirror, docs, tests, checklist ui-consistency-checklist-p01d.md.
Checks: build/typecheck/lint green; engine 389, shared 339, admin 274, API 3 files 42 pass. Engine/shared new tests failed before src change (verified); API e2e fail-first by reasoning (no DTO max / no size rule on HEAD).
Not run: admin browser UI verify (per instruction).
