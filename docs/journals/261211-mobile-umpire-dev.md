---
type: journal
date: 2026-12-11
plan: plans/261211-1040-vttf-mobile-app
tags: [mobile, umpire, session, offline-queue]
---

# M2 trọng tài — phiên đăng nhập và điểm chờ gửi trên dev

## Bối cảnh

Người dùng đồng ý hoàn thiện M2 sau khi rà tiến độ thấy M1 đã có code, M2 mới có API/queue và hai lỗi chưa đạt kiểm tra. Làm tiếp tại worktree `F:/wtt/.worktrees/mobile-dev`, giữ thay đổi M1 và tài liệu của checkout chính.

## Việc đã làm

- Nối đăng nhập/đổi mật khẩu, danh sách trận và GAME/POINT vào app, dùng phiên nhân sự và luật backend sẵn có. Giữ finish và confirm là hai thao tác riêng.
- Sửa lỗi type của UNDO và kiểm media type; tăng kiểm lost ACK, storage failure, account switch, background/blur, denied/conflict/held state và draft chưa lưu.
- Giao diện giữ rõ điểm đã ở server, điểm chờ trên máy và thao tác cần đối soát. GAME có bản sửa trong bộ nhớ và cảnh báo rời màn; POINT lưu bền trước gửi.
- Unit mobile 86/86, gateway 130/130, API liên quan 98/98, toàn client 629/629 đạt ở snapshot này. Preview fixture 16/16 tách với browser/backend thật 1/1 integration/16 bước GAME/POINT, có kiểm DB và dọn fixture. Export Web/iOS/Android, build API/client và dependency check đạt; review độc lập 9,5/10. Public hồi quy giải/chi tiết/lịch, không tuyên bố đã chạy lại đủ M1 cũ.

## Nhìn lại

Kiểm queue riêng chưa đủ để kết luận UI offline đúng. Màn chọn chế độ ban đầu chờ `/live` thành công mới gắn queue, khiến điểm đã lưu không hiện khi reload mà endpoint offline. Đưa một queue theo origin/user/match lên màn cha giải quyết việc khôi phục và tránh hai chủ cùng gửi.

Huỷ request không chứng minh server chưa commit. Khi mất phản hồi, POINT phải đối chiếu idempotency/sequence; GAME và chốt kết quả phải đọc lại trạng thái trước thử tiếp. Một timer polling hoặc đổi GAME sang POINT cũng không được âm thầm bỏ bản người dùng đang sửa.

Phiên không phải chỉ có đăng nhập/đăng xuất: cần trạng thái đang xác minh, mật khẩu tạm, offline chưa kiểm và quyền bị chặn. Session generation phải đổi đồng bộ trước khi huỷ request; response đến muộn không được đăng nhập lại tài khoản cũ hoặc gửi queue của người trước. Modal native là portal, nên ẩn cây màn hình chưa đủ: prompt cũng phải kiểm focus/foreground/session.

## Quyết định

Tái dùng Better Auth/RBAC/score engine hiện có, thêm bearer transport chỉ ở prefix mobile. SecureStore chỉ chứa token; không lưu mật khẩu. Tách dữ liệu POINT theo server/account/match và giữ thao tác bị từ chối; không rebase điểm để cưỡng ép gửi. Không coi bundle JS hay Chromium preview là APK/IPA hoặc kiểm native.

## Tiếp theo

Chốt review độc lập và cập nhật kế hoạch theo bằng chứng cuối. Sau đó cần Android/iPhone/iPad thật cho SecureStore, kill/restart, font/screen reader, bàn phím, deep link và mạng thực tế; HTTPS/staging, bản cài ký và store vẫn là cổng riêng.
