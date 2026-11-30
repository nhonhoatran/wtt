# UI verify — P12 failed-jobs card (Adj-1)

Checker: separate agent (not the author). Worktree `F:\wtt-wt\p12`, uncommitted. Checklist: `ui-consistency-checklist.md` Adj-1 (lines 73-78) + copy row (line 129). Bound: the checklist's own — 5 dashboard card files + the 2 side cards with their own query (online-requests-card, recent-activity-card). Calibration (planted difference) is the dispatcher's step; not run here.

**Verdict: PASS with 2 fixes** (link target, queue-row links) **+ 3 copy fixes** in the new labels.

## Checklist items
| Item | Result |
|---|---|
| holder: antd `Card`, string title, right column after `OnlineRequestsCard`, before activity log | pass — failed-jobs-card.tsx:26, dashboard-page.tsx:79 |
| who sees it: hidden without queues permission | pass — failed-jobs-card.tsx:16,24 (`action: 'read'`; menu uses `list`, menu-groups.ts:145). Both are ADMIN-only (permissions.ts:38-44), and the API guard is `queues.read` (admin-job-health.controller.ts:16), so nobody sees a difference |
| loading / failure / refresh | pass — Skeleton rows 1 (:28), secondary "Không tải được hàng đợi xử lý." (:30), `refetchOnWindowFocus` (:21) |
| counts as `CountRow`, gold Tag, zero shown | pass — count-row.tsx:17-19 byte-identical to the old inline row; zero shown as "0 lỗi" (Q3 default) |
| link: existing menu target as `extra` "Xem tất cả", no new path literal | **differs (how it opens)** — see D1. Path literal lifted into `QUEUE_DASHBOARD_PATH` (menu-groups.ts:54), menu reuses it: good |
| copy: "Hàng đợi xử lý" · "lỗi" · "Không tải được hàng đợi xử lý." · "Xem tất cả" | pass, all four as recorded |

## Differences
```
apps/admin/src/pages/dashboard/failed-jobs-card.tsx against the dashboard side cards
  D1 "Xem tất cả" (:26)   plain <a href> opens bull-board in the SAME tab, leaving the SPA — the menu's link to the same page
                          opens a new tab (admin-sider.tsx:72 window.open '_blank','noopener'), as do the other 2 links that
                          leave the SPA (event-hub-actions.tsx:63, schedule-actions.tsx:45). 3 of 3 open a new tab.
  D2 queue rows (:34)     every row links to the same QUEUE_DASHBOARD_PATH as the extra: 8 links, 1 destination, in one card.
                          The family: online-requests rows each go to their own list (2 rows, 2 destinations, no extra);
                          recent-activity has the one extra link and plain rows. No card repeats a destination.
```
Fixes:
- D1 — failed-jobs-card.tsx:26: `extra={<a href={QUEUE_DASHBOARD_PATH} target="_blank" rel="noopener noreferrer">Xem tất cả</a>}`; and count-row.tsx:18 href branch: `<a href={href} target="_blank" rel="noopener noreferrer">{label}</a>`.
- D2 — pick one:
  - (a, simplest) drop `href` at failed-jobs-card.tsx:34; CountRow already falls back to `Typography.Text` (count-row.tsx:18), matching recent-activity's plain rows + one extra. Then remove the now-unused `href` prop from count-row.tsx (YAGNI).
  - (b) deep-link each row to its queue: `href={`${QUEUE_DASHBOARD_PATH}/queue/${encodeURIComponent(queue.name)}`}` (bull-board 9.x queue route — needs a browser check against the running API, see below).

## The two extras and the new copy
- **Stale-worker line "Tiến trình nền không phản hồi."** (:36) — keep. Element and style match the card family's own fault text (`Typography.Text type="secondary"`, online-requests-card.tsx:40, recent-activity-card.tsx:23). Phrasing follows the project's "… không phản hồi" (http-client.ts:103 "Máy chủ không phản hồi kịp."). "Tiến trình nền" is a new term (0 other admin uses), acceptable for an admin-only card. Judgment, not a deviation: it is an alarm rendered as the quietest text, after 7 rows; the dashboard's attention mark is the gold Tag (dashboard-page.tsx:59 "Cần xử lý: …"). If the lead wants it louder, `Tag color="gold"` above the rows is the family's way — not required.
- **Queue-row links** — see D2.
- **7 queue labels** (job-queue-labels.ts:3-9), against strings already in admin:

| queue | written | verdict | fix |
|---|---|---|---|
| maintenance | Bảo trì định kỳ | new, ok | — |
| media | Xử lý hình ảnh | differs: admin says "ảnh", never "hình ảnh" ("Đang xử lý ảnh…" rich-text-field.tsx:187; "Không xử lý được ảnh." media-upload-support.ts:11) | `media: 'Xử lý ảnh'` |
| import | Nhập dữ liệu Excel | differs: the same dashboard says "Nhập Excel" (live-events-card.tsx:39; also "Xác nhận nhập Excel") | `import: 'Nhập Excel'` |
| revalidate | Làm mới trang công khai | reused (schedule-actions.tsx:51) | — |
| ranking | Tính bảng xếp hạng | differs: the project's string is "Tính lại bảng xếp hạng" (audit-log-labels.ts:53 for `ranking.recompute`; draw-impact-text.ts:40) | `ranking: 'Tính lại bảng xếp hạng'` |
| publishing | Đăng bài đã hẹn giờ | new, ok (nearest "Hẹn giờ đăng bài", article-publish-actions.tsx:53, names the scheduling act, not the job) | — |
| public-mail | Gửi email tài khoản | new, ok | — |

Unknown queue → raw name (:12): fine.

## CountRow extraction / online-requests-card look
No change. The extracted body (count-row.tsx:17-19) is identical to the removed inline one; online-requests-card passes `to` (:43-44) → same `Link` branch. Screenshots 1440-failed.png / 390-failed.png show both cards' rows and gold tags identical in size, gap and colour.

## True, but not this task's
- `QUEUE_DASHBOARD_PATH` is a relative `/api/v1/...` path, so it targets the admin origin, not `API_BASE_PATH` (runtime-config.ts:10, api-url.ts). The menu link already did this; if a deployment sets an absolute API_BASE_PATH on another origin, both break. The comment at menu-groups.ts:53 ("lives on the API origin") reads as if it were resolved there.
- Browser test "results operator has no card" (failed-jobs-card.browser.mjs) proves absence on the operator's results home, not on the dashboard; gating is still proven by `enabled: canRead` + jobHealthCalls 0.

## Not evaluated (needs a browser / running stack)
- Where the links land: bull-board reached at `/api/v1/admin/queues` from the admin origin (proxy), and the option (b) per-queue route.
- Antd token numbers (spacing/type/link colour) are in node_modules (blocked); compared by element and by screenshot only. Link colour in the theme renders near text colour — same for the family.
- RecentActivityCard was not rendered in the screenshots (recentActivityLimit 0), so the card stack with all 4 side cards, and the long-label wrap of a 12+ "lỗi" tag next to the longest label at 390px, were not seen together. Zero-state screenshots (1440-zero, 390-zero) not opened; the failed-state ones cover the same layout.
- Keyboard order/focus: anchors and Link are native; not exercised.

## Cost
1 page compared (+ 2 sibling cards, dashboard-page). ~19 project files opened (incl. 2 screenshots, checklist), ~13 searches (Bash/grep). Estimate; one checker, no subagents.
