# Vận hành ngày thi đấu (match day)

> Cập nhật: 2026-12-07 (V4: mục điểm trực tiếp) · Phạm vi: W3 (P16 tải và cache, P18 tự làm mới và bảng TV). Nguồn đối chiếu: `apps/client/src/proxy.ts`, `apps/client/src/components/common/auto-refresh.tsx`, `apps/client/src/app/api/health/route.ts`, `apps/api/src/modules/public-events/public-site.query.ts`, `scripts/load/run-matchday-load.mjs`, `package.json` (`test:load:matchday`), `.env.example`.
> Cài đặt và biến môi trường xem [deployment-guide](./deployment-guide.md). Hành vi tự làm mới và bảng TV xem [public-site](./public-site.md#tự-làm-mới-và-bảng-tv-w3-p18).
> Hướng dẫn cho người dùng (không kỹ thuật): [trọng tài bấm điểm](./huong-dan-trong-tai-bam-diem.md) · [BĐH: lịch, giờ dự kiến và trực tiếp](./huong-dan-ban-to-chuc-lich-va-truc-tiep.md).

## Contents
- [Giới hạn tốc độ trang công khai](#giới-hạn-tốc-độ-trang-công-khai)
- [Tải lại TV và thiết bị](#tải-lại-tv-và-thiết-bị)
- [Preflight trước ngày thi đấu](#preflight-trước-ngày-thi-đấu)
- [Điểm trực tiếp (V4)](#điểm-trực-tiếp-v4)
- [Chạy tải matchday](#chạy-tải-matchday)

## Giới hạn tốc độ trang công khai

Giới hạn mặc định của site công khai là `public.rateLimit.maxRequests` = 600 lượt trong cửa sổ 60 giây, theo IP (xem [Rate limit](./public-site-cache-seo-security.md#rate-limit)). Một địa điểm có nhiều thiết bị sau cùng một NAT dùng chung một IP, nên có thể chạm ngưỡng:

| Tình huống | Lượt xem trang mỗi phút (ước lượng) |
|---|---|
| Một tab mở, trang giải tự làm mới | ≈ 2 |
| 300 điện thoại sau một NAT của địa điểm | ≈ 600, bằng ngưỡng mặc định |

Quy trình:

1. Trước ngày thi đấu, vào `/settings`, nhóm **Truy cập site công khai**, đặt `public.rateLimit.maxRequests` khoảng 3000. Giữ `public.rateLimit.windowSeconds` = 60. Giá trị hợp lệ từ 30 đến 100 000.
2. Sau giải, đặt lại giá trị cũ (mặc định 600).

Khi vượt ngưỡng, trang GET nhận 429 kèm `Retry-After` và `Refresh: <Retry-After>`, nên tab tự tải lại khi hết cửa sổ thay vì đứng ở trang lỗi.

## Tải lại TV và thiết bị

- **Không deploy client trong giờ thi đấu.** Nếu buộc phải deploy, tải lại (reload) các màn TV và tab đang mở sau khi deploy.
- Trang giải đang diễn ra và bảng TV tự làm mới theo `MATCHDAY_REVALIDATE_SECONDS` (`.env.example` ghi 30). Chu kỳ có lệch ±20 % và lùi dần khi lỗi, tối đa 300 giây.
- Bảng TV ở chế độ kiosk cần Chromium ≥ 105 hoặc Safari ≥ 15.4 (CSS `:has`). Trình duyệt cũ vẫn xem được bảng, nhưng còn thấy header và footer của site.
- Mỗi bảng TV dùng `/events/<slug>/board?session=<mã>`. Mở URL mà không có `session` thì bảng chọn session theo giờ hiện tại.

## Preflight trước ngày thi đấu

| # | Việc | Cách kiểm |
|---|---|---|
| 1 | `GET /api/health` của client công khai trả 200 và không cache | `curl -s -D - -o /dev/null https://<client-domain>/api/health` thấy `200` và `cache-control: no-store` |
| 2 | Quy tắc Traefik chặn `/api/revalidate` khớp đúng path, không dùng `PathPrefix(/api)` | Xem router của client trong Dokploy. Nếu là `PathPrefix(/api)`, bảng TV và trang giải sẽ ngừng làm mới |
| 3 | Client đã deploy cùng lúc hoặc trước API | Quy trình phát hành, bước 5 trong [deployment-guide](./deployment-guide.md#quy-trình-phát-hành). API mới gửi tag `players-list` |
| 4 | Ngưỡng giới hạn tốc độ đã nâng | `/settings`, `public.rateLimit.maxRequests` khoảng 3000 (mục trên) |
| 5 | Có một bảng TV thử với session đang diễn ra | Mở `/events/<slug>/board` trên màn TV thật, chờ một chu kỳ làm mới |

## Điểm trực tiếp (V4)

Áp dụng khi giải bật `liveScoringMode = POINT` (xem [match-results](./match-results.md#chấm-điểm-từng-quả-v4-04c-1-và-04c-2)). Giải ở `GAME` thì không có gì ở mục này.

- **Giới hạn của route `/api/live/[slug]/[matchNo]`:** 6000 lượt mỗi phút mỗi IP. Bộ đếm nằm trong bộ nhớ của từng instance client, không dùng Redis. Nếu chạy N replica client, trần thực tế là N × 6000 mỗi IP.
- **Số lượt poll:** mỗi trang trận đang LIVE poll mỗi khoảng 3 giây, nên một điện thoại tốn khoảng 20 lượt mỗi phút. Nhiều người xem cùng một IP (NAT của địa điểm) dùng chung trần này.
- **Điện thoại trọng tài** ghi qua `POST /admin/matches/:id/points`, không đi qua route công khai nên không tính vào trần trên. Mất mạng thì điểm được giữ trên máy đến khi có mạng lại (tối đa 24 giờ).
- **Trước giờ thi đấu:** thử bấm điểm trên hai bàn, kiểm tra màn hình công khai ở 390 px. Đổi chế độ giải không được khi còn trận LIVE (409 `LIVE_SCORING_MODE_LOCKED`), nên đặt chế độ trước giờ bắt đầu.
- **Nếu tỷ số công khai chậm hơn điện thoại:** chờ khoảng 2 giây (TTL cache). Nếu vẫn lệch, reload trang công khai.

### Khóa điểm sau "Kết thúc trận"

`liveScoring.refuseTapsAfterFinish` mặc định bật. Nếu từng có người lưu công tắc này ở trạng thái tắt thì dòng đã lưu vẫn giữ hành vi cũ. Kiểm tra: `SELECT value FROM "AppSetting" WHERE key = 'liveScoring.refuseTapsAfterFinish';`. Muốn theo mặc định mới thì xóa dòng đó (Cài đặt, nút Đặt lại).

## Chạy tải matchday

Lệnh: `pnpm test:load:matchday` (script `scripts/load/run-matchday-load.mjs`). Kịch bản k6 đơn lẻ cho trang giải nằm ở `tests/load/` (xem [README](../tests/load/README.md)).

- **Chỉ chạy trên DB local có tên kết thúc `_test`.** Script ghi dữ liệu thật vào DB, nên từ chối mọi DB khác. Cần đủ: `MIGRATE_CONFIRM_TARGET` khớp target, `APP_ENV=test`, `QUEUE_PREFIX=kamito-tt:test`.
- k6 chạy trong container `grafana/k6` qua WSL. Script thử `localhost` trước, rồi tới IP gateway của WSL để đến các dịch vụ chạy trên Windows.
- Tham số `--report=<đường dẫn>` ghi thêm báo cáo ra file. Đường dẫn phải là đường dẫn kiểu Windows. Báo cáo `report.md` cũng được ghi vào thư mục kết quả của lần chạy.
- Số đo chỉ mang tính tham khảo khi máy còn chạy container khác. Báo cáo ghi rõ điều này.
- Số đo đối chiếu của W3 (P16): p99 API dưới 1,5 s, không request nào quá 5 s. Ngưỡng `statement_timeout` 15 s được chọn từ số đo này.
