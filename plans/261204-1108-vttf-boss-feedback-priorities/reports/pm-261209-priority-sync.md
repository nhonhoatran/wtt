# Đồng bộ ưu tiên — 2026-12-09

Wave 9 đã merge/push `9193c5aa`; ba bản sửa cổng CI đã push `eb40207f`. Theme A được owner chọn, đang QA trên `v5/p05b`; chưa tính là đã nghiệm thu. Cả hai chương trình vẫn `in-progress` vì còn cổng vận hành và việc có chủ ý để sau.

## Phạm vi đồng bộ

Project-manager đã quét đủ **101 phase**: 26 phase VTTF và 75 phase match-day, đối chiếu commit, source và các báo cáo gate. Sửa 61 file kế hoạch ở lượt đầu, cập nhật header/bảng tiến độ và backfill checkbox triển khai/test cũ có bằng chứng. Mapping trước/sau được giữ ở `test-results/priority-pm-261209/sync-summary.json`; log test không đưa vào Git.

Lead đã kiểm diff các nhóm V5/W3/W5–W7, giữ riêng các yêu cầu visual, thiết bị thật và red-on-base chưa có bằng chứng. Lượt actionlint mới có ShellCheck đạt exit 0 nên đóng thêm đúng một checkbox P14.

| Kế hoạch | Phase đã quét | Đạt | Còn mở |
|---|---:|---:|---:|
| VTTF 261204-1108 | 26 | 236 | 32 |
| Match-day 261130-0948 | 75 | 291 | 43 |

Số liệu tính cả checkbox inline, là ảnh chụp trước khi kết thúc QA theme. Không dùng tỷ lệ checkbox để tuyên bố tỷ lệ sẵn sàng production; một cổng staging có thể quan trọng hơn nhiều task triển khai.

## Kết quả đã có bằng chứng

- Wave 9: review độc lập 9,5/10; ELO production mới 10/10, không retry; merge giữ tree khớp candidate. [Tester](tester-261209-priority-release.md), [Git](git-manager-261209-priority-release.md).
- Dependency ExcelJS: override unzipper 0.12.4, audit 0 high/critical; worker 35/35, API import/export 70/70, typecheck/build đạt. Còn 4 moderate/1 low. [Tương thích](tester-261209-dependency-compatibility.md).
- Desktop: sửa popup đúng combobox và hàng nút trọng tài với font rộng, focused 10/10; full actionlint 1.7.7 có ShellCheck exit 0. Các bản sửa đã push; CI remote được theo riêng. [Chẩn đoán](debugger-261209-ci-desktop.md), [Git/CI](git-manager-261209-ci-follow-up.md).
- Local rehearsal: 47 migration, drift hai nhóm có dữ liệu, backup/restore 16 bảng khớp manifest, DB riêng đã dọn. [Preflight](tester-261209-release-preflight.md).
- README, roadmap, changelog, deployment guide và journal đã cập nhật trạng thái thực tế; báo cáo tiến độ đầu phiên được giữ như snapshot lịch sử.

## Việc đang thực hiện

Theme A có implementation và unit/build ban đầu; runtime runner đầu sai cấu hình nên được giữ như bằng chứng thất bại, không tính xanh. Tester đang chạy đúng phạm vi trên DB riêng. Review yêu cầu giữ nguyên markup CLASSIC ở TierBadge; lead đã sửa và chờ xác minh lại. CI remote trên `eb40207f` bắt thêm lỗi session telemetry khi có release và login rate limit trong public fixture; debugger đang chẩn đoán trước sửa.

## Cổng còn mở

Staging/production cần target Dokploy, domain và quyền truy cập thật. Backup off-site/mã hóa/RPO, SMTP domain, thiết bị PWA/QR/chấm điểm thật, quy chế/param ELO và các kiểm visual/red-baseline chưa đủ chứng cứ vẫn mở. Không đổi mặc định CLASSIC, không bật ELO hoặc PWA trên dữ liệu thật trong lượt này.

Không có task hoàn tất nào trong phạm vi đồng bộ chưa ánh xạ được vào phase. Các task tools không có trong runtime; trạng thái được giữ ở plan/report có thể review.
