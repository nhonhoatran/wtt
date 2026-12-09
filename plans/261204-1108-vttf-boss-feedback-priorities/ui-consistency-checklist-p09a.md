# UI-consistency checklist — P09a admin English locale (`admin.englishEnabled`)

Đọc 2026-12-09 trên `main` b9aecec. Cỡ việc: refactor qua nhiều trang (khung admin + 2 trang) → chạy đủ finding-patterns. Admin (`apps/admin`, antd 5 + Refine, theme `@kamito/ui-tokens/antd-theme`). Không có trang mới; chỉ thêm 1 mục menu và đổi chữ. Nếu file này khác code, code đúng.

## Reference (không ai chỉ định; planner chọn, mức 7)
- Mục chọn ngôn ngữ → dropdown tài khoản trong `layout/admin-header.tsx` (holder duy nhất chứa thao tác của người dùng: "Đổi mật khẩu", "Đăng xuất").
- Cách ghi nhãn chuyển ngôn ngữ → client `components/layout/locale-switcher.tsx` + `nav.switchTo` (nhãn ghi bằng ngôn ngữ đích: "English" / "Tiếng Việt").
- Lưu lựa chọn → `components/stored-choice.ts` (6 file dùng; tìm `useStoredChoice|readStoredChoice|writeStoredChoice`).

## Checklist (theo thứ tự đọc trang)
- [ ] Header bar — không thêm phần tử nào vào thanh header; ở `compact` (<lg) và 360 px header giữ nguyên bố cục — vị trí task đổi, giữ holder hiện có (tránh tràn ngang 360 px đã sửa ở 08).
- [ ] Mục ngôn ngữ — item đầu tiên trong `Dropdown menu.items` của header, trước "Đổi mật khẩu"; không icon (như "Đổi mật khẩu"; chỉ "Đăng xuất" có icon, 1 trên 2); label là ngôn ngữ đích: đang VI hiện "English", đang EN hiện "Tiếng Việt"; bọc `<span lang="en">`/`<span lang="vi">` — cách ghi theo client `nav.switchTo`. Chỉ hiện khi `adminEnglishEnabled === true`.
- [ ] Bấm mục → đổi ngay, không tải lại trang, không thông báo toast; dropdown đóng — không có tiền lệ toast cho lựa chọn hiển thị (Sáng/Tối của màn bốc thăm cũng đổi im lặng).
- [ ] Menu trái + breadcrumb — vẫn `MENU_GROUPS`, chỉ thay `label` qua `localizeMenuGroups`; icon, thứ tự, nhóm không đổi; nhãn EN dài có thể xuống dòng trong sider 2 dòng tối đa, không cắt chữ bằng ellipsis mới.
- [ ] Vai trò dưới tên người dùng — `ROLE_LABELS` (VI) / `ROLE_LABELS_EN`, cùng `Typography.Text type="secondary"` `fontSizeSM`.
- [ ] Trang đăng nhập — giữ Card `maxWidth: 400`, `Title level={3}`; không thêm switch (quyết định DP5); chữ EN theo bảng dưới.
- [ ] Trang Cài đặt — setting mới đi qua `SettingField` boolean chung (Switch "Bật/Tắt" → "On/Off"), tab nhóm mới "Giao diện quản trị" / "Admin interface"; không UI riêng — shared piece, 1 renderer cho mọi setting.
- [ ] Lỗi tải / không quyền / mất mạng — vẫn `LoadError` (22 file), `RequireAccess`, `OfflineBanner`; chỉ đổi chữ — shared piece.
- [ ] Trạng thái giải — vẫn `StatusTag` (22 file) với map nhãn theo locale; màu không đổi.
- [ ] Nút Refine (`CreateButton`, Save, Delete…) — chữ đi qua `i18nProvider` (`en.ts`); nút có `children` riêng ("Thêm giải") dịch trong copy của trang.
- [ ] `html[lang]` — đổi theo locale (hiện admin không có thuộc tính `lang` nào ngoài `index.html`; 0 kết quả `lang=`).
- [ ] Không chép từ client: CSS `localeGroup` / dấu `|` và link đổi URL (admin không có locale trong URL); không chép chữ VI của reference vào khóa mới.

## Thuật ngữ EN (mới; người đọc duyệt). Ưu tiên chữ client `en.json` khi đã có
| VI | EN | Nguồn |
|---|---|---|
| Giải đấu | Tournaments (menu) / Tournament | mới — client dùng "Events" (xem DP10) |
| Nội dung (của giải) | Events | client `event.hero.contents` |
| Vận động viên / VĐV | Players / player | client `nav.players` |
| Xếp hạng / Bảng xếp hạng | Rankings | client `nav.rankings` |
| Đơn vị | Unit | client `players.unit` |
| Hội viên | Membership | client `account.membership.title` |
| Nhà tài trợ | Sponsors | client `footer.sponsors` |
| Đăng xuất / Đăng nhập | Sign out / Sign in | client `auth.account.signOut`, `nav.signIn` |
| Thử lại | Try again | client `error.retry` |
| Tổng quan | Overview | mới |
| Nhập tỷ số | Score entry | mới |
| Cài đặt hệ thống | System settings | mới |
| Đổi mật khẩu | Change password | mới |
| Đăng nhập quản trị | Admin sign in | mới |
| Quản trị giải đấu (tagline) | Tournament admin | mới |
| Trọng tài / Tổng trọng tài / Điều hành kết quả / Quản trị | Umpire / Referee / Results operator / Administrator | mới, theo ITTF ("Referee" = tổng trọng tài) |
| Bật / Tắt · Mặc định · Khôi phục mặc định · Đã chỉnh | On / Off · Default · Restore default · Changed | mới |
Câu: sentence case, có dấu chấm cuối như bản VI; không dấu chấm than.

## Verify (cờ tắt, rồi cờ bật)
- [ ] Cờ tắt: menu tài khoản đúng 2 mục như cũ; ảnh chụp 1440 và 360 giống trước.
- [ ] Cờ bật, VI: thêm đúng 1 mục "English"; không chữ nào khác đổi.
- [ ] EN: các vùng trong phạm vi không còn chữ VI (trừ tên giải, tên người, nhãn/mô tả từng setting, lỗi API — ngoài phạm vi); 360×640 không tràn ngang; sider desktop không vỡ dòng quá 2.
- [ ] Bàn phím: mở dropdown bằng Enter, chọn mục bằng mũi tên + Enter; focus ring như mục khác.
- [ ] Đọc màn hình: mục đọc "English" bằng giọng EN (nhờ `lang`).

## Cost
Đã mở ~30 file dự án, ~25 lần tìm; đọc `finding-patterns/SKILL.md`, `words.md`, `checklist.md` (không đọc `values`/`conventions` riêng: không có giá trị màu/khoảng cách mới). Không đo tương phản (không có màu mới).
