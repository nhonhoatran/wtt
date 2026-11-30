# Phase 01 — Split near-cap docs (Group A)

**Status: completed (1f69de4)** · docs-manager report `reports/docs-manager-261130-p01-docs-split.md`

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-01-split-near-cap-docs.md`
Blocked by: none. Parallel with P02, P03 (they touch no docs). Executed by a `docs-manager` agent.
<!-- Updated: Validation Session 1 - keep redirect stubs under moved headings (lead) -->

## Context Links
- `.claude/.ck.json` `docs.maxLoc: 800`; `.claude/agents/docs-manager.md` §6 (split on semantic boundaries)
- `docs/system-architecture.md` (798 lines, 20 H2), `docs/project-changelog.md` (794 lines, 26 dated H2)
- Tooling expects both files to exist (`.claude/rules/documentation-management.md`, docs-manager agent): they stay as entry points.

## Overview
Priority P2 · status completed · effort S (~2 h). Move whole sections, unchanged in wording, into sibling topic files in `docs/` (flat, same folder, so every relative link inside moved text keeps working). Rewrite every inbound anchor link in `docs/**` + `README.md`; leave a one-line stub under each moved H2 so unknown outside links still land somewhere.

## Key Insights (verified 2026-11-30 on `206ec6b`)
- Anchor check on HEAD (GitHub slug rule below): 372 anchor links in `docs/*.md` + `README.md`, **0 broken**. Target after split: still 0.
- `plans/**`, `docs/journals/**`, `.claude/**`, code: links to these two files carry **no anchors** → nothing to rewrite there.
- No hook or script reads the two files' content.

## Requirements
- F: `system-architecture.md` ≤ ~380 lines; each new file < 250; `project-changelog.md` keeps the 2026-11-24..29 entries; archive gets 2026-11-12..20 (closed, never grows).
- F: moved text is byte-identical except links that must change; headings keep their exact text (so anchors are identical in the new file).
- NF: Vietnamese, file header block like siblings (`> Cập nhật: 2026-11-30 · Nguồn đối chiếu: …`), kebab-case names.

## Architecture
| New file | Sections moved from `system-architecture.md` (line ranges at HEAD) |
|---|---|
| `docs/architecture-data-and-media.md` | `## Dữ liệu` 156-275 (migration list, catalogs, events, media model) + `## Upload ảnh (phase 04)` 276-342 |
| `docs/architecture-players-and-imports.md` | `## Vận động viên và đăng ký (phase 05)` 343-494 |
| `docs/architecture-competition-and-public.md` | `## Bốc thăm và vòng bảng (phase 06)` 495-536, `## Nhập, lịch và revalidate (phase 07)` 537-581, `## Site công khai (phase 08)` 582-601, `## Xếp hạng và hồ sơ công khai (phase 10)` 602-608 |
| `docs/project-changelog-archive-2026-11-12-to-2026-11-20.md` | changelog lines 230-794 (`## 2026-11-20 — Phase 08–12: kiểm dịch vụ thật…` down to `## 2026-11-12 — Phase 01…`) |

Stays in `system-architecture.md`: Tổng quan, Thành phần, Luồng mạng, Luồng khởi động, Health endpoints, Xác thực và phân quyền, Tài khoản người xem, Dịch vụ dùng chung, Packages dùng chung, Admin: menu và module, CMS/SEO, Chưa xây dựng, Quyết định kiến trúc, Liên quan. Contents list points moved entries to the new files. Stub form: `## Dữ liệu` + `Đã chuyển sang [architecture-data-and-media.md](./architecture-data-and-media.md#dữ-liệu).`
Slug rule for the checker: `text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu,'').replace(/ /g,'-')`, backticks stripped, duplicates `-1`, skip fenced code.

### Inbound links to rewrite (file:line at HEAD → new target)
- `#dữ-liệu` → data file: `code-standards.md:146`, `development-roadmap.md:86`, `deployment-guide.md:594`
- `#upload-ảnh-phase-04` → data file: `deployment-guide.md:199`, changelog `:708` (moves to archive)
- `#queue-import`, `#giới-hạn-và-bảo-vệ-file-import` → players file: `code-standards.md:402,421`
- `#thứ-tự-khóa` → players file: `scheduling.md:288`; `#gộp-vđv` → players: `online-registration.md:240`; `#quyền-xem-dữ-liệu-cá-nhân` → players: `auth-and-rbac.md:132`
- `#bốc-thăm-và-vòng-bảng-phase-06` → competition file: `code-standards.md:432`; `#thứ-tự-khóa-phase-07` → competition: `code-standards.md:441`
- `#nhập-lịch-và-revalidate-phase-07` → competition: `match-results.md:5`, `cache-revalidation.md:5,242`
- `#route-apirevalidate-ở-client-phase-08` → competition: `cache-revalidation.md:27`, `deployment-guide.md:602`, changelog `:536` (archive)
- `#site-công-khai-phase-08` → competition: `public-site.md:6`, changelog `:488` (archive)
- unchanged: `auth-and-rbac.md:422` `#tài-khoản-người-xem-public` (section stays)
- Internal links that become cross-file: arch `:51` `#upload-ảnh-phase-04`; inside moved Upload text `:278` `#quyết-định-kiến-trúc` → `./system-architecture.md#…`; inside moved phase 05 text `:470,493` → competition file; inside moved phase 07 text `:565` `#thứ-tự-khóa` → players file. `:268,409,416,533` stay internal to their new file.
- Changelog anchors → archive file: `system-architecture.md:727` (phase 09 entry), `development-roadmap.md:16,17,18,19 (2 links),20,22,119`.

## Related Code Files
- Modify: `docs/system-architecture.md`, `docs/project-changelog.md`, `docs/{code-standards,development-roadmap,deployment-guide,scheduling,online-registration,auth-and-rbac,match-results,cache-revalidation,public-site}.md` (link lines only), `README.md` (docs table rows only, lines ~221-231: add the 3 topic files to "System architecture" cell, archive to "Changelog" cell)
- Create: the 4 files in the table above
- Delete: none
- Must not touch: anything outside `docs/**` and `README.md`; `plans/**` (historic, no anchors); `docs/journals/**` content.

## Implementation Steps
1. Write the anchor checker in the scratchpad (rule above): parse `](path#anchor)` and `](#anchor)` in `docs/*.md` + `README.md`, resolve relative path, compare to heading slugs. Run on HEAD → record `checked: 372, broken: 0`.
2. Cut sections into the new files exactly (copy ranges, keep heading levels). Add header block + 1-line purpose + "Xem tổng quan: [system-architecture.md](./system-architecture.md)".
3. Replace each moved H2 in `system-architecture.md` with its stub; update Contents.
4. Changelog: move lines 230-794 to the archive file with header `# Project Changelog — lưu trữ 2026-11-12 đến 2026-11-20`; add `## Lưu trữ` at the end of `project-changelog.md` linking it.
5. Rewrite every link in the list above; then run the checker → 0 broken, and grep that every old anchor target still exists somewhere (stub or new file).
6. README docs table rows. `wc -l docs/*.md` all < 800.

## Tests
- Doc-link check (scripted, scratchpad): must report 0 broken after the change; a negative control (temporarily point one link at `#khong-co`) must report 1, proving the checker works. No code tests (docs only).

## Checks
```bash
cd /f/wtt && wc -l docs/*.md README.md
node "<scratchpad>/check-doc-anchors.mjs" "F:/wtt"        # checked >= 372, broken 0
git diff --stat -- . ':!docs' ':!README.md'               # must be empty
```

## Todo List
- [x] Baseline checker run recorded
- [x] 3 architecture topic files + stubs + Contents
- [x] Changelog archive + pointer
- [x] 20 inbound architecture links (21 found, 1 unchanged) + 9 changelog links rewritten; internal cross-file links fixed
- [x] Checker 0 broken; line counts under cap; README table

Sync note: 4 pre-existing missing-file links to `reports/tester-261125-client-figma-regression.md` remain (deployment-guide, development-roadmap, project-changelog, public-site). Tracked in plan W8. Phase text says 26 changelog H2; actual 29 (split used actual boundaries).

## Success Criteria
Both files < 400 lines; all docs < 800; checker 0 broken with ≥ 372 links checked; `git diff` limited to `docs/**`, `README.md`; moved text diff shows only link edits.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Slug mismatch for Vietnamese/em-dash headings | M×M | Same slug rule on HEAD (0 broken proves it matches current links) |
| Other docs pass edits docs in parallel | L×M | P01 is the only docs owner in group A; docs-manager pass for A runs after P01 |
| Lost content in cut/paste | L×H | `git diff --word-diff` review: moved blocks show as pure moves |

## Security Considerations
Docs only; no secrets moved. Keep credential-free examples as they are.

## Next Steps
Later docs passes (after each group) write into the new topic files. Rollback: `git checkout -- docs README.md`.

## Unresolved questions
1. Keep the H2 stubs permanently or drop them after W8 (no known external links)? Default: keep.
