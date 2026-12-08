# Umpire finish button (missed in 04c-2)
- API: no change needed. POST/DELETE /admin/matches/:id/finish already `matches.update` (UMPIRE has it) + `assertMayWrite` scopes umpire to own match (403 MATCH_NOT_ASSIGNED). Existing e2e match-finish-and-duration covers admin, umpire own (200), other umpire (403), no version bump, audit.
- UI: new umpire-finish-bar.tsx (full-width danger-outline row under toolbar, 56px, Popconfirm "Kết thúc trận này?", "Hủy kết thúc" when finishedAt set). Shown when server LIVE + canEnter. Reserved alert slot and columns untouched.
- Offline queue rule: button disabled until queue empty (pending 0, not sending), tooltip explains; avoids stamping end before last points land.
- DRY: results/use-match-finish.ts shared with desk MatchFinishButton.
- Tests: browser spec umpire-point-scoring (360 and 390) new case: blocked while unsent, cancel sends nothing, finish, undo, column box unchanged, no overflow. 18/18 pass. Admin lint/typecheck/test pass.
- Docs: trọng tài guide (new section), organizer guide note, match-results.md.
