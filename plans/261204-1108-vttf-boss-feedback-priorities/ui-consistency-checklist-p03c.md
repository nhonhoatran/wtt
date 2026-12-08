# UI consistency checklist, phase 03c (entry gate copy)

Read 2026-12-07 from the code; the code wins if a line and the code disagree. Done by hand (the skill is not callable in this session). Only copy changes, no new screen.

## A. Admin refusal text (no new component)

- [x] add-entry feedback (`add-entry-feedback.tsx`, 1 of 1): renders `issues[].message` as `Typography.Text type="danger"` in `role="alert"`; the "Vẫn thêm (cần lý do)" link shows only when every issue is `overridable` (`use-add-entry.ts:38`), so a MEMBERSHIP_REQUIRED issue (`overridable: false`) offers no override field. No change needed.
- [x] team roster modal (`use-team-roster.ts refusalFeedback`): override offered when every issue has `overridable !== false`; the roster route strips the flag (`issueSummary`), so the gate refusal sends `overridable: false` explicitly. No admin change.
- [x] import preview error cell and row decision: messages shown as plain text (as for other row errors); the message names the player and the year, and row `data.overridable` stays false.
- [x] online-registration labels (`online-registration-labels.ts`): flags are only stored for overridable issues; MEMBERSHIP_REQUIRED refuses before a flag exists, so no label.

## B. Client visitor error

- [x] registration form error: the 422 `ENTRY_INELIGIBLE` with `issues:[{code:'MEMBERSHIP_REQUIRED'}]` maps to own copy `account.errors.MEMBERSHIP_REQUIRED` through the existing `ownErrorCopy` hook (same path as `TEAM_REGISTRATION_UNSUPPORTED`); shown in the existing form message area.
- [x] vi/en key added in both files, same position (after `ENTRY_INELIGIBLE`-group codes).
- [x] no link in the copy (a plain sentence naming the "Hội viên" section of the account); the visitor never receives another player's name.
