# Checklist UI — 05b Quốc gia

Owner đã chọn A ngày 2026-12-09. Plan được reviewer duyệt trước triển khai.

## Finding patterns / values

| Bề mặt | Mẫu hiện có | Quốc gia |
|---|---|---|
| Header | ink, cao 56/72, chữ trắng, Archivo | ink nâu, viền vàng 3px qua selector theme |
| Results strip / live scoreboard | data navy + live vàng chanh | data đỏ sẫm + live vàng sao |
| Hero | ink, ảnh opacity .3, primaryStrong CTA | gradient dataDeep → ink, CTA đỏ cờ |
| Thẻ giải | surface trắng, border, radius8 | nền giấy ấm quanh thẻ trắng, radius12, shadow nhẹ |
| Heading | thang cỡ hiện có, weight700/800 | Be Vietnam Pro400–800, tracking −.01em |
| Button | radius4, min44/48px | radius6, giữ kích thước/tương tác |
| Admin | antd-theme đọc tokens gốc | không đổi |

CLASSIC giữ nguyên các giá trị hiện có (#EC1E24 / #0F285D / Archivo), chỉ thêm shadow.card=none. Thiếu/không hiểu display.theme từ cache → CLASSIC.

## Implementation guardrails

- [ ] Chỉ CLASSIC/NATIONAL, mặc định CLASSIC, ADMIN sửa qua setting có audit.
- [ ] CLASSIC không thuộc tính data-site-theme, không thêm class font theme, không tải font NATIONAL.
- [ ] NATIONAL đủ token + các cặp tương phản ≥4.5; live chỉ trên panel tối.
- [ ] Viewport/manifest/offline/readable text cùng đọc theme hiện hành; worker version đổi theo offline theme.
- [ ] Selector header/hero/card/heading chỉ khi NATIONAL; bản in và admin CLASSIC giữ nguyên.
- [ ] Không tràn ngang390; vi/en; 4 route chính ở390/1440; focus và touch targets giữ nguyên.
- [ ] Axe các route công khai, Lighthouse4 route, print9/9, unit/API/PW.

## Verification

Đang thực hiện; chỉ đánh dấu sau bằng chứng chạy thật, screenshots trong test-results không commit.
