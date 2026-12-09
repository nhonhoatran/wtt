---
date: 2026-12-09
scope: phase-05b-national-theme-runtime-qa
status: awaiting-final-qa-and-integration
---

# Theme Quốc gia: font, bản in và lifecycle worker

## Bối cảnh

User yêu cầu tiếp tục QA và tích hợp sau báo cáo tiến độ. Theme A đã được chọn và triển khai ở `v5/p05b`; hai bản sửa Sentry/session và fixture login đã có commit local. Tiếp tục từ bằng chứng đã giữ, giữ CLASSIC mặc định và các cổng vận hành riêng.

## Kết quả và chẩn đoán

Core theme/bản in NATIONAL có lượt 14/14; runtime chấm POINT và worker/offline/recovery 6/6; CLASSIC print 9/9; axe NATIONAL 72 trang không vi phạm. Các lượt này có scope riêng, chưa thay cho kết quả sau sửa bố cục cuối.

Lighthouse phát hiện trang giải performance 83 và CLS khoảng 0,267. So lạnh trên cùng build: CLASSIC không dịch chuyển; NATIONAL dùng fallback Arial được Next phóng 110,36%, khiến trạng thái giải từ hàng hai nhảy lên hàng một khi font thật tải xong. Hero và nội dung dịch lên 31 px. Tắt metric fallback đơn thuần không giải quyết mọi nhãn; kiểm tên dài còn phát hiện cột chữ một ký tự trong prototype grid đầu.

Kế hoạch cuối đặt quy tắc nhóm rõ ràng trên NATIONAL mobile: track có giới hạn, trạng thái hàng riêng, đầu trang rút gọn xếp dọc. Giữ font options, CLASSIC, desktop và print. Review source 9,5/10; gate sau build phải giữ Lighthouse 85/90/95 và CLS ≤ 0,1, có tên giải dài thay vì chỉ fixture ngắn.

Worker NATIONAL đã tạo cache offline đúng màu nhưng chưa activate khi response HTML của worker cũ còn stream. Đây là lifecycle của trình duyệt; test đóng/mở document trong cùng context giữ nguyên storage rồi kiểm controller/cache/offline/online recovery. Không đổi chính sách lưu trang/API hoặc ép tải lại người dùng để đạt assertion.

## Bài học và quyết định

"Không tràn ngang" chưa chứng minh nhãn dễ đọc. So ảnh và hình học trước/sau font giúp phân biệt lỗi font với async streaming; test giữ font rồi thả tái hiện được cả lỗi nhóm badge và tên gần ngưỡng xuống dòng. Bản in cần renderer đợi async Server Component và giữ các kiểm PDF/chiều cao thực. Kết quả focused hoặc review tĩnh không thay được Lighthouse, QA cuối hay CI remote.

## Việc tiếp

Chờ lượt production cuối, tổng hợp bằng chứng theo scope, gộp theme với hai bản sửa CI rồi push và theo CI trên HEAD thực tế. Staging/production, SMTP, backup ngoài máy chủ/RPO, thiết bị thật và quyết định ELO tiếp tục là cổng vận hành; user đã chốt lượt này tập trung QA và tích hợp.
