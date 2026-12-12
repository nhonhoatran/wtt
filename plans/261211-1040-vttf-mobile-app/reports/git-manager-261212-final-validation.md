---
date: 2026-12-12
role: git-manager
scope: final-mobile-ci-candidate-and-secret-preflight
status: preflight-passed-full-root-quality-and-final-sync-pending
branch: feat/mobile-dev-continuation
baseline: 3bfffdf1f1b87d7a168555c98383189da33f14fd
---

# Git preflight — sửa CI mobile và kế hoạch M3a

**Preflight phạm vi/secret đạt; chưa stage, commit, push hoặc merge.** Đã đọc `ck-git` cùng safety/commit standards, áp dụng context tiết kiệm theo `ck-context-engineering`. Chỉ audit worktree mobile; root test source cuối đang chạy. Cần receipt toàn root/quality và root giao lệnh cuối trước đóng gói.

## Snapshot đã kiểm

- Branch **`feat/mobile-dev-continuation`**, HEAD **`3bfffdf1`**, index **trống**. Không staging kiểu toàn repo.
- Snapshot có **34 file ứng viên**: **3** placement, **2** heuristic/privacy test, **1** worker fixture, **25** docs/plan/report và **3** M3a plan-only. Báo cáo này tạo sau snapshot là file thứ 35; docs/tester/PM còn thay đổi nên snapshot này **chưa phải index cuối**.
- Allowlist chỉ bao gồm sáu file implementation/config/test đã review, ba tài liệu/journal liên quan và `plans/261211-1040-vttf-mobile-app/`. **0 path ngoài scope**, **0 env/artifact/generated/node_modules/private-key** trong ứng viên.
- `git check-ignore` xác nhận root/client/mobile env local, root-test log, mobile `dist` và Prisma generated đều bị bỏ qua. Không đọc/in secret hoặc đưa env thật vào commit.
- `git diff --check` exit 0. `.gitleaksignore` giữ nguyên SHA-256; không thêm allowlist hoặc sửa config.
- **Gitleaks 8.30.1**, binary đã có tại `F:/wtt/test-results/ci-fixes-261210/tools/gitleaks-8.30.1/gitleaks.exe`, quét bản sao chính xác 34 file bằng `dir --redact=100 --exit-code 1`, dùng `.gitleaksignore` hiện có: **exit 0 / 0 finding**. Hash mọi file trước/sau scan khớp. Quét này không phải toàn lịch sử hoặc CI secret-scan.

Receipt/manifest hash và báo cáo redacted: `test-results/mobile-git-final-261212/preflight-5ed8a4a8-c100-4649-9426-5656a6e87a90/`. Không đưa snapshot/log/receipt ignored vào commit. Sau final PM/docs/tester sync phải quét snapshot/index lại, bao gồm report này.

## Chia commit cụ thể

| Commit đề xuất | File |
|---|---|
| `fix(ci): isolate placement engine test budgets` | `package.json`; `packages/competition-engine/vitest.config.ts`; `packages/competition-engine/src/group-placement-winner-byes.test.ts` |
| `fix(shared): exclude canonical UUID tails from CCCD leak checks` | `packages/shared/src/cccd-format.ts`; `packages/shared/src/cccd-format.test.ts` |
| `test(worker): keep retention claims on owned fixture players` | `apps/worker/src/public-mail/pending-registration-retention.test.ts` |
| `docs(mobile): plan verified athlete accounts and membership QR` | `phase-m3-athlete-account-and-membership.md`; `reports/planner-261212-m3-continuation.md`; `reports/code-reviewer-261212-m3-plan.md`, tất cả dưới app plan |
| `docs(mobile): record CI regression fixes and final validation` | Hai docs + journal, `plan.md`, hai phase M2 và mọi report CI/PM/docs/tester/Git hiện hành đã đồng bộ; stage exact list từ manifest cuối, không lấy artifact |

M3a commit chỉ kế hoạch đã duyệt; checkbox **1/13** chỉ review thiết kế, chưa implementation. `plan.md` tích hợp link/trạng thái trong commit docs sau M3a tránh link đích chưa commit. Không trộn PWA/worktree khác hoặc bảy tài liệu/kế hoạch tracked đã đổi sẵn tại `F:/wtt`. Báo cáo tiến độ mới ở checkout chính cũng nằm ngoài mọi commit mobile.

## Điều kiện trước commit/push

1. Exact `pnpm test` cuối kết thúc thành công tới Node script tail, source hash/env bất biến; quality/lint/typecheck/invisible/graph kiểm đúng source và mọi skip có sẵn ghi rõ. Engine/focused pass chưa đủ.
2. PM đồng bộ toàn ba phase + M1; docs/journal/tester/Git khớp receipt. Giữ remote CI **7/7 đúng SHA mới**, native/staging/M4 mở tới bằng chứng riêng.
3. Root chỉ dẫn cuối; stage exact allowlist theo năm nhóm, kiểm `git diff --cached --check`, path/index và secret trước từng commit. Không force push, không merge main.
4. Push thường lên branch draft hiện có sau test gate theo chỉ dẫn root; CI SHA mới là gate tiếp theo, không tự suy local pass là remote green.

Không có blocker phạm vi/secret được phát hiện. Chưa kiểm toàn history/index cuối; không tuyên bố packaging hoàn tất hoặc source đã push từ preflight này.
