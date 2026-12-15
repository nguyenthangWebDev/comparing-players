# Lịch thi đấu thật (football-data.org + nhập tay)

Trang `/fixtures/` và dải "Trận kế tiếp" đọc `src/data/fixtures.json`. File này đang là **dữ liệu minh họa** (`"source": "demo"`)
cho tới khi bạn bật nguồn thật theo các bước dưới đây.

## Bật nguồn thật (một lần)
1. Đăng ký tài khoản miễn phí ở football-data.org, lấy API token.
2. GitHub → repo → Settings → Secrets and variables → Actions → New repository secret, tên **`FOOTBALL_DATA_KEY`**.
   Không dán khóa vào chat hay mã nguồn.
3. Workflow hằng ngày có bước "Lấy lịch thi đấu sắp tới (football-data.org)" tự chạy khi có secret.
   Chạy tay trên máy: `FOOTBALL_DATA_KEY=... npm run fixtures:fd` (chỉ máy bạn / Actions, không chạy từ cloud của phiên làm việc).

## Giải lấy từ API
`src/data/football-data-leagues.json`: mã giải (PL, PD, SA, BL1, FL1, CL, ELC, DED, PPL, BSA), số ngày tới (`days`) và số ngày đã qua (`pastDays`).
Gói Free: 10 request/phút (script nghỉ 7 giây giữa các giải). Giải không có trong gói (403) bị bỏ qua, không làm hỏng cả lượt.
Gặp 429/401 giữa chừng hoặc không giải nào lấy được → giữ nguyên `fixtures.json` cũ, không ghi dữ liệu dở dang.

## Lịch nhập tay
MLS và Saudi Pro League (Messi, Ronaldo) không có trong gói Free của football-data.org theo hiểu biết của mình, chưa xác minh.
Thêm trận vào `src/data/fixtures-manual.json` (xem ví dụ trong trường `$comment`). Trận nhập tay cùng ngày + cùng cặp đội
với trận từ API thì bản nhập tay thắng. Cần gõ lại sau mỗi vòng đấu vì không có nguồn tự động.

## Lưu ý
- Logo đội lấy từ `crest` của API (hotlink `crests.football-data.org`); thiếu thì dùng huy hiệu chữ viết tắt.
- Nhãn nguồn ở chân trang đổi theo `source` (`football-data.org` / `API-Football` / "Dữ liệu minh họa").
- Script `npm run fixtures:fetch` (API-Football) vẫn còn cho gói trả phí; hai script cùng ghi `fixtures.json`, chỉ nên bật một.
- Đã kiểm thử phần chuyển đổi/gộp dữ liệu và chạy thử script với API giả; **chưa chạy với API thật** vì chưa có khóa.

## Bảng xếp hạng
- Tab "Bảng xếp hạng" xuất hiện khi chọn một giải có dữ liệu trong `src/data/standings.json` (phục vụ ở `/data/standings.json`).
- `npm run fixtures:fd` lấy thêm `/competitions/{mã}/standings` cho từng giải (thêm 1 request/giải, nên chạy lâu hơn: khoảng 2–3 phút với 10 giải).
  Lỗi một giải chỉ bỏ qua bảng của giải đó. Vùng đi cúp/xuống hạng cấu hình trong `src/lib/standings.ts` (`ZONES`) cho 5 giải lớn.
- Hiện file là dữ liệu minh họa (`scripts/demo-standings.mjs`) cho tới khi workflow chạy với khóa thật; **chưa chạy với API thật**.

## Dữ liệu nhập tay và lượt cập nhật tự động
`npm run fixtures:fd` luôn gộp lại `fixtures-manual.json` (bản nhập tay thắng) và `standings-manual.json` (bảng nhập tay thay bảng cùng giải,
đánh dấu `source: "manual"`), nên lượt cập nhật tự động hằng ngày không xóa dữ liệu nhập tay. Giải chỉ có bảng xếp hạng (chưa có trận) vẫn hiện
ở cột trái và mở thẳng tab bảng. Đặc tả dữ liệu: `docs/DATA-REQUEST.md`.
