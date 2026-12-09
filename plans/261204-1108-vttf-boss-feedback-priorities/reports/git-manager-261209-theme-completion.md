---
date: 2026-12-09
scope: phase-05b-and-ci-follow-up-integration
status: prepared-awaiting-qa
---

# Git — chuẩn bị tích hợp theme và sửa CI

## Trạng thái đã xác minh

Lượt chuẩn bị chỉ đọc Git và nội dung thay đổi; chưa stage, commit, merge hoặc push. Báo cáo này là file duy nhất git-manager tạo.

| Checkout | HEAD / nhánh | Trạng thái |
|---|---|---|
| `F:/wtt` | `c51dc608`, `main` | Hơn `origin/main` 2 commit Sentry/login đã review; index trống; thay đổi còn lại là README/docs/plans/reports |
| `F:/wtt-wt/v5-p05b` | `9193c5aa`, `v5/p05b` | Theme source/test đang QA; index trống |
| Remote `main` | `eb40207feb48b45737ae360d03e9bea56213ca30` | Xác nhận bằng `git ls-remote`; CI cũ chưa xanh |

Không có nhánh remote `v5/p05b` trong kết quả truy vấn. Không cần push nhánh trung gian để tích hợp local; push `main` một lần sau gate cuối tránh hủy CI đang chạy.

## Rà phạm vi và secret

- Scan nội dung dòng thêm của diff và file mới: 87 file root, 43 file theme ở thời điểm chuẩn bị. Không in nội dung nghi credential.
- Không có hit hình dạng AWS/GitHub/API credential, private key hoặc URL kết nối có mật khẩu. Không có `.env`, key hoặc file credential trong phạm vi thay đổi được Git nhìn thấy.
- Marker rộng `token/password/secret` có trong tên token thiết kế, tài liệu và fixture; phải scan lại đúng index trước mỗi commit. Kết quả này không thay cho scan history của CI.
- `test-results/**` được Git ignore; không đưa raw log, ảnh, env hoặc PDF test vào commit.
- `pnpm-lock.yaml` và `pnpm-workspace.yaml` ở theme khớp byte với root; thay đổi là override ExcelJS unzipper đã có trong root `3be6444e`.
- Các file mới của theme đều dưới 200 dòng. Những file sẵn có vượt 200 dòng là API public-site spec, header CSS và print spec; không tạo file mới quá giới hạn.
- `layout-shift-diagnostic.spec.ts` còn là file mới lúc chuẩn bị; tester phải chuyển vào artifact hoặc thay bằng regression có assertion trước chốt phạm vi.

## Thứ tự tích hợp dự kiến

1. Chờ tester và reviewer đóng M2/CLS, Lighthouse, runtime, print, ảnh và scope test cuối. Re-read diff, kiểm index trống, whitespace, invisible-character guard và secret.
2. Commit riêng đúng hai file dependency alignment nếu còn khác base nhánh theme; sau đó commit source/test/checklist feature theo danh sách cụ thể, bỏ diagnostic thuần. Không dùng `git add -A` toàn repo.
3. Sau PM/docs hoàn tất, commit đúng các file Markdown root đã review. Không đụng `.env`, index hoặc thay đổi chưa được lead ánh xạ.
4. Fetch remote và kiểm `origin/main` không có commit mới ngoài baseline đã biết; nếu có thì đối chiếu và tích hợp bình thường, không reset/rebase phá trạng thái.
5. Theo quyết định lead, không thêm merge `main` vào theme khi các bản sửa CI không giao source và dependency đã khớp. Nếu có conflict thật thì đối chiếu nội dung đã review; không stash hoặc force.
6. Sau kiểm tích hợp cần thiết, gộp theme vào `main` bằng `--no-ff`; ghi SHA feature, merge, tree và parents. Root phải sạch trước push, trừ file report được lead chủ ý giữ lại. CI remote trên tree kết hợp sẽ xác minh tích hợp.
7. Normal-push `main` một lần, xác minh SHA remote bằng `ls-remote`; theo CI trên chính SHA cuối. CI cũ và focused pass không chứng minh lượt mới xanh.

## Cổng còn mở

Chờ lead gửi kết quả QA/review và lệnh thực hiện Git. Theme chưa commit/merge trong lượt chuẩn bị; staging/thiết bị thật và quyết định vận hành giữ riêng trong kế hoạch.
