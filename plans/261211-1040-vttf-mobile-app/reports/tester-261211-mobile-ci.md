---
date: 2026-12-11
role: tester
scope: mobile-ci-runner-export-and-real-backend
status: pass-local-remote-ci-pending
branch: feat/mobile-dev-continuation
base: 4bb4d939
---

# Mobile CI — kiểm thử local

**PASS** cho diff CI/runner hiện tại. Kiểm ngày 11/12 trên Windows / Node **26.13.1**, pnpm **11.3.0**. Không dùng kết quả này thay cho Linux / Node 24.15 CI, máy native hoặc staging.

## Kết quả

| Phép kiểm | Kết quả | Bằng chứng |
|---|---|---|
| Syntax bốn script mới | PASS | `node --check` runner/contract/contract-test/export-checker |
| YAML workflow | Parse PASS; job mobile-browser và origin HTTPS đúng | Parser `js-yaml` đã cài, không thêm dependency |
| Frozen lock integrity | PASS, lock SHA-256 không đổi | `pnpm install --frozen-lockfile --lockfile-only --ignore-scripts`; không reinstall node_modules |
| Contract mới | **2/2** | Từ chối target/cổng sai; preview env không chứa server/provider secrets |
| Toàn bộ root script tests | **74 pass / 0 fail / 1 skip**, 75 tổng, 6,11 giây | Skip POSIX orphan-group chỉ chạy ở Linux; Windows nested-child abort test đạt |
| CLI target không khớp | Bị từ chối trước spawn/tạo run directory | `runner-probes.json` |
| CLI preview port bận | Bị từ chối; listener ban đầu vẫn chạy | `runner-probes.json` |
| Runner mobile được track | **1/1 browser backend thật**, GAME 8 + POINT 8 bước; 0 page error | Exit 0; runner pass; hai cleanup fulfilled |
| Expo export Web/iOS/Android | PASS, 49,24 giây | Origin `https://mobile-ci.example.test`; bundle JS/Hermes, chưa phải APK/IPA ký |
| Export checker | PASS, **79 file** | HTTPS origin có trong web JS; không có bảy giá trị server giả lập, quét UTF-8/UTF-16LE |
| Diff whitespace | PASS | `git diff --check` |

Root tests gồm hành vi process helper được runner dùng lại: cổng bận, service chết, log/exit-record lỗi, abort dừng tool và nested child. Không chạy lại 86 mobile/629 client unit đã đạt khi source sản phẩm không đổi. Hai contract test là tập con của root script tests, không cộng lần hai.

## Backend thật và cleanup

Chỉ dùng **`127.0.0.1:35433/kamito_tt_mobile_m2_test`**, Redis `127.0.0.1:36380`, APP_ENV=test và namespace test. Trước chạy: không có kết nối DB khác đang active, không có runner mobile hoặc listener ở cổng 3101/35431/8082. Wrapper ignored kiểm target trước spawn và không in env/credentials.

Lượt runner: **21:52:26–21:53:02 GMT+7**, 36,0 giây; Vitest child 33,1 giây. Probe vẫn dùng Expo → Next gateway → Nest → PostgreSQL/Redis thật; không mock response. GAME/POINT receipt đều `status=pass`, `actualBackend=true`, tám bước mỗi luồng và không lỗi trang. Test đọc lại DB kiểm OFFICIAL, bên thắng, số ván/trọng tài và idempotency POINT.

Sau chạy: event/player/user/session/entry/match/point đều **0**; audit **2**, bằng baseline trước lượt chạy. Cả ba cổng mobile được giải phóng. Receipt ghi preview exit 1 trên Windows do runner chủ động `taskkill` sau browser exit 0; đây là shutdown service, không phải browser failure. Hai cleanup fulfilled.

SHA-256 root `.env` trước/sau mỗi lượt giữ nguyên. Env preview chỉ gồm đường dẫn OS và cờ Expo do contract tạo; không có DB/Redis/AUTH/SSR/provider secret. Export dùng OS env tối thiểu cộng **bảy giá trị server giả lập riêng biệt** để kiểm rò bundle; không truyền secret root vào Metro export và không lưu giá trị thật trong report.

## Bằng chứng giữ local, Git ignore

- `test-results/mobile-ci-261211-review/`: wrapper kiểm target, kết quả/log scripts/browser/export/checker, probes và `source.json` giữ SHA-256 các file diff đã kiểm.
- `test-results/mobile-browser-4dc584ad-aa12-4bb4-bda8-6f739fe9fa31/`: runner result, process exits và log preview/browser.
- `test-results/mobile-m2-real-cdd27d4a-5821-4a6f-bc65-a7ec829915cf/`: GAME/POINT receipt, log và ảnh 390px.

## Giới hạn và bước tiếp

Không đo coverage hoặc thực thi môi trường Linux ở phiên này. Root script skip POSIX là có chủ ý; CI Linux phải chạy nhánh đó. Cài thực Android/iPhone/iPad, SecureStore/lifecycle native, mạng thật, HTTPS staging, ký app và store vẫn mở. Có thể commit/push feature và mở draft PR; chỉ đóng remote-CI checklist sau khi CI trên source mới có kết luận.
