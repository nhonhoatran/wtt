# Docs update for V1 (branch v1/integration, HEAD ed4b76a)

**Scope:** docs/*.md in worktree F:/wtt-wt/v1-int. No code, plans or commits.

## Already on the branch (checked, left as is)
- `docs/public-site.md`: section "Thương hiệu VTTF (V1, P01b)", publicAccounts master switch, match switches.
- `docs/draws-and-groups.md`: group size 3..20, `GROUP_TOO_LARGE`.

## Changed
- `docs/auth-and-rbac.md`: `draw.defaultGroupSize` range 3–16 → 3–20. Added rows for `public.match.showSummary`, `public.match.showPath`, `site.logoStyle`, `site.logoMediaId`. Defaults marked as deliberate exceptions (D1, D5).
- `docs/project-changelog.md`: header date 2026-12-04; new entry 2026-12-04 (V1: Thêm / Đổi / Sửa / Breaking, commit list).
- `docs/development-roadmap.md`: header date; "Bổ sung 2026-12-04" line. V1 is done on the branch and not merged to main, pending owner review.
- `docs/deployment-guide.md`: new "Thương hiệu VTTF và icon (V1, 2026-12-04)" section (no migration, no new env, default-visible changes, icon regen and `--check`).
- `docs/system-architecture.md`: `brand-mark.ts` in the ui-tokens row.
- `docs/code-standards.md`: `generate-brand-icons.mjs` in the scripts tree.

## Not changed
- `docs/architecture-data-and-media.md`: the AppSetting key list there is the phase 04 list and stays accurate.
- No new migrations, env vars or `.env.example` keys in the diff.

## Unresolved / for owner
1. Two new defaults differ from "default = current behaviour": `public.match.showSummary` is off (the summary line disappears on deploy), and `site.logoStyle` is `WORDMARK` (the header changes to the VTTF wordmark). Both are documented as decisions D1 and D5 in the plan. Owner to confirm before deploy.
2. The roadmap says "merge after W8 gate green" from the plan. I did not check the gate result. The memory note says W8 is green on local main, not pushed.
3. The validator run shows pre-existing noise (plan links relative to the worktree, config-key false positives). Nothing flagged for the lines I added.
4. The changelog's 2026-12-03 entry does not mention W8, so the W8 landing has no entry yet. Not touched here.
