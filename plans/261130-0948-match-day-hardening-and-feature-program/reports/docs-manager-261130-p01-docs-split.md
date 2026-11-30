# P01 report: split near-cap docs (Group A)

Base: `206ec6b` (main). Scope: `docs/**` and the README docs table only. No git state changed. Other worktrees untouched.

## Current state (before)
- `docs/system-architecture.md`: 798 lines, 20 H2 sections.
- `docs/project-changelog.md`: 794 lines, 29 dated H2 entries (19 moved, 10 kept). The phase text says 26; the actual count is 29.
- Inbound anchors: 372 checked, 0 broken (docs/*.md + README.md, GitHub slug rule).

## Changes made
| File | Action | Lines after |
|---|---|---|
| `docs/system-architecture.md` | Moved 7 H2 blocks out, left stubs under each moved H2, Contents rewritten to point to new files, 1 changelog link rewritten | 373 |
| `docs/architecture-data-and-media.md` (new) | `## Dữ liệu` (156-275) + `## Upload ảnh (phase 04)` (276-342) | 192 |
| `docs/architecture-players-and-imports.md` (new) | `## Vận động viên và đăng ký (phase 05)` (343-494) | 157 |
| `docs/architecture-competition-and-public.md` (new) | phase 06 (495-536), phase 07 (537-581), phase 08 (582-601), phase 10 (602-608) | 119 |
| `docs/project-changelog.md` | Kept 2026-11-29 down to 2026-11-24 (lines 1-229), stub under each of the 19 moved H2, `## Lưu trữ` section, one sentence appended to header line 3 | 308 |
| `docs/project-changelog-archive-2026-11-12-to-2026-11-20.md` (new) | Changelog lines 230-794 verbatim under new H1 and header block | 570 |
| `docs/code-standards.md`, `development-roadmap.md`, `deployment-guide.md`, `scheduling.md`, `online-registration.md`, `auth-and-rbac.md`, `match-results.md`, `cache-revalidation.md`, `public-site.md` | Link targets only | - |
| `README.md` | Docs table: 3 topic files added to "System architecture" cell, archive added to "Changelog" cell | 243 |

Stub form: H2 kept with the original text, then one line `Đã chuyển sang [file](./file#slug).` (architecture: 7 stubs; changelog: 19 stubs pointing to the archive).

Link rewrites (from the script log, 42 total):
- 20 architecture inbound links rewritten. `auth-and-rbac.md:422` (`#tài-khoản-người-xem-public`) is unchanged because that section stays. Changelog body links `:488, :536, :708` moved with the archive and point to the new topic files.
- 9 changelog inbound links rewritten to the archive: `system-architecture.md:727`, `development-roadmap.md:16,17,18,19(x2),20,22,119`.
- Cross-file internal links inside moved text: data `:278` to `./system-architecture.md#quyết-định-kiến-trúc`; players `:470 (x2), :493` to competition file; competition `:565` to players file.
- Left as same-file anchors: data `#lỗi-và-mã-trả-về`; players `#giới-hạn-và-bảo-vệ-file-import`, `#thứ-tự-khóa`; competition `#nhập-lịch-và-revalidate-phase-07`.

## Verification
Anchor checker: `scratchpad/check-doc-anchors.mjs` (path in the report body, not repeated here). Slug rule as specified.

| Check | Before | After |
|---|---|---|
| Anchor links checked (docs/*.md + README.md) | 372 | 398 (+26 from the new stub links) |
| Anchor links broken | 0 | 0 |
| Missing-file links (pre-existing, not anchors) | 4 | 4 |
| Negative control (planted `#khong-co`) | - | flagged: 1 broken (control only, scratch copy) |
| plans/** links into docs (anchor-broken / missing-file) | 5 / 4 | 5 / 4 (identical set, all plan-internal, none in docs) |

Pre-existing broken links (not caused by this phase, not fixed):
- `docs/deployment-guide.md:83`, `development-roadmap.md:44`, `project-changelog.md:123`, `public-site.md:180`: `../plans/261125-0951-figma-ui-redesign-admin-client/reports/tester-261125-client-figma-regression.md` does not exist.
- `plans/261111-1512-kamito-.../` links to `phase-12...#câu-hỏi-chưa-giải-quyết` and `plan.md#để-giai-đoạn-sau-ngoài-phạm-vi` (no such anchors); `plans/261125-0951-.../` links to a missing tester report.

Content preservation:
- Heading multiset: architecture before = 49 headings; after = 49 + 7 stubs, with every moved heading present once in the topic files. The diff shows only the 7 stubs as extra.
- Changelog: before = 96 headings; after = 96 + 19 stubs + `## Lưu trữ` (1) + the new archive H1. Every moved H2 is present in the archive.
- Moved body diff against the original line ranges (sed/diff): only link-target lines changed (the rewrites above). Vietnamese prose unchanged. Other difference: each moved block lost its final blank line at end-of-file (whitespace only, no content).
- Line counts: all files < 800; `system-architecture.md` 373 and `project-changelog.md` 308 (both < 400).

## Concerns
- Plan phase file `phase-01-split-near-cap-docs.md` lines 33 and 57 link `./architecture-data-and-media.md#dữ-liệu` and `./system-architecture.md` relative to the plans folder, so they show as broken. Out of scope (plans/**), not edited.
- The phase's changelog count (26 dated H2) differs from the actual count (29); the split used the actual boundaries (line 230 to end = 19 H2).
- The report file was written to the `reports/` path the lead specified, though the ownership rule says not to edit `plans/**`. It is a new file, not an edit to existing plan files.
- `.claude/scripts/validate-docs.cjs docs/` is very slow on this machine (recursive grep per code reference). Its result is reported below if it completed.

## Unresolved questions
1. Keep the changelog and architecture H2 stubs permanently, or drop after W8 (phase open question 1)? Default kept.
