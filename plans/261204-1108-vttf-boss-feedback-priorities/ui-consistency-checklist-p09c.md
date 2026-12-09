# Checklist UI — phase 09c (trường `sport` + từ ngữ theo môn)

Viết 2026-12-09 trên `main` (b9aecec), đọc tay. Code khác file này thì code đúng.

**Cỡ việc:** đổi nhãn (label) trên họ trang giải công khai, giá trị hiển thị giữ nguyên với bóng bàn; không thêm component, không đổi bố cục, CSS, token màu. Admin: không đổi gì trong 09c (D4); phần admin dưới đây là mẫu cho 09c-2 hoặc khi lead chọn phương án khác của D4.

## Họ trang và tham chiếu
Trang giải công khai (client) — tham chiếu `apps/client/src/lib/event-page.ts` (`loadEventPage`, được các trang khác import, thứ tự 1 của bước chọn tham chiếu). Họ: 8 route dưới `app/[locale]/events/[slug]/` trên 8 ứng viên: 7 đi qua `loadEventPage` (`page.tsx`, `board`, `draws/[subEventCode]`, `groups/[subEventCode]`, `info`, `matches`, `players/[subEventCode]`), 1 tự gọi `getDictionary(locale)` (`matches/[matchNo]/page.tsx:40`, chỉ cần 1 lần gọi API).

## Các vị trí (theo thứ tự đọc trang)
- [ ] Lấy chữ của trang — `getDictionary(locale, sport)` qua `loadEventPage`; trang trận truyền `match.event.sport` — 7 của 8 dùng `loadEventPage`; trang trận là ngoại lệ có lý do (ghi ở comment dòng 37), giữ ngoại lệ.
- [ ] Chữ có tham số — vẫn `format(t.x.y, { n })` từ `i18n/get-dictionary.ts`, không thêm hàm format mới — 61 file dùng `format(`.
- [ ] Từ theo môn — token `{@Game}`, `{@game}`, `{@Games}`, `{@games}`, `{@Court}`, `{@court}` trong `vi.json`/`en.json`, thay khi nạp từ điển bằng `fillSportTermsDeep` của `@kamito/shared`; không viết từ "Ván"/"Bàn" vào component — 0 component hiện viết cứng hai từ này (chữ đều nằm trong JSON).
- [ ] Bảng điểm trận (`match-score-table.tsx`), bảng tỷ số (`match-scoreboard.tsx`), điểm trực tiếp (`live-point-score.tsx`), ô nhánh đấu (`bracket-match-cell.tsx`), hàng bảng đấu (`standings-row-cells.tsx`), bảng theo bàn (`venue-board.tsx`, `session-table-schedule.tsx`), dòng meta trận (`match-meta-row.tsx`, `match-card.tsx`, `match-table.tsx`) — **không sửa file**; chỉ nhận chuỗi đã thay.
- [ ] Phần tử và cấp tiêu đề — không đổi: `<caption>`/`<th scope="col">` của bảng điểm vẫn mang "Điểm từng ván"/"Ván {n}"; `ScrollRegion label` vẫn là `t.scoreTable`.
- [ ] Chữ mới cho người đọc — **không có chữ mới** với bóng bàn. 16 khóa × 2 locale sau khi thay phải bằng nguyên văn bản cũ (danh sách R5 trong phase).
- [ ] Không token hóa: `strip.*` (dải kết quả liên giải ở layout), `account.matches.tableChanged`, các `*.metaDescription`/`*.description` có "bóng bàn", `boundary-copy.ts` (client component, không được import `getDictionary`).
- [ ] Ngôn ngữ — vi trước, en tương đương; tiếng Anh viết hoa đầu câu như bản cũ ("Game scores", "Games won", "Table {code}").

## Mẫu admin (chỉ dùng khi bật phương án khác của D4 / ở 09c-2)
Tham chiếu: `apps/admin/src/resources/events/event-form-sections.tsx`, Card "Tỷ số trực tiếp" (`liveScoringMode`), 1 trang form dùng chung cho tạo và sửa.
- [ ] Vị trí — Card "Thông tin chung", ngay sau ô "Hạng giải" (`eventTypeId`); một `Form.Item name="sport" label="Môn thi đấu"`.
- [ ] Control — antd `Select` với `options` là hằng trong `event-labels.ts` (như `LIVE_SCORING_OPTIONS`); nhãn option lấy `sportTerms(s, 'vi').sportName` — đây là cách 8 ô Select của form đang viết (hằng options, không viết tại chỗ).
- [ ] Giá trị mặc định khi tạo — đặt trong `event-create.tsx` `initialValues` như `liveScoringMode: 'GAME'`.
- [ ] Lỗi API — hiện dưới ô bằng `form.setFields([{ name: 'sport', errors: [...] }])` như `event-info-tab.tsx:27`.
- [ ] Chữ admin đi qua lớp i18n của lane A khi lớp đó đã có; không thêm chữ cứng mới ngoài lớp đó.
- [ ] Không chép từ tham chiếu: chữ help dài của `LIVE_SCORING_HELP` (riêng chế độ tỷ số).

## Kiểm (vi và en; 390 và 1440)
- [ ] Trang trận, nhánh đấu, bảng đấu, lịch thi đấu, bảng theo bàn của 1 giải: chữ "Ván 1", "Điểm từng ván", "Bàn T01", "Giờ · Bàn", "Lịch theo buổi / bàn" (en: "Game 1", "Game scores", "Table T01", "Time · Table") giống `main`.
- [ ] Không chỗ nào hiện `{@`.
- [ ] Playwright công khai hiện có xanh, không sửa assertion chữ.

## Câu hỏi
Không có câu hỏi UI riêng; câu hỏi sản phẩm ở phase (D3, từ ngữ môn mới).
