# Dùng API-Football (gói Free)

## Gói Free được gì, không được gì

| | Gói Free | Gói Pro (~19 USD/tháng, theo bảng giá lúc viết — kiểm tra lại trên trang giá) |
|---|---|---|
| Request | 100/ngày, khoảng 10/phút | 7.500/ngày |
| Mùa giải | **chỉ 2022, 2023, 2024** | tất cả, gồm mùa hiện tại |
| Cập nhật hằng ngày (mùa 2026-27) | **không được** (API trả lỗi "Free plans do not have access to this season") | được |

Vì vậy gói Free dùng để:
1. **Chạy thử toàn bộ luồng với dữ liệu thật** (chọn khoảng ngày trong 2022–2024).
2. **Nạp số liệu các mùa 2022-23 → 2024-25** cho cầu thủ thật.

Khi muốn site tự cập nhật mỗi ngày bằng số liệu thật, nâng lên gói trả phí: code giữ nguyên, chỉ bỏ biến `API_FOOTBALL_SEASONS`.

> Điều khoản: trước khi **đăng công khai** số liệu lấy từ API, đọc điều khoản sử dụng của API-Football về hiển thị lại dữ liệu.

## 1. Đăng ký và lấy key

1. Vào **https://dashboard.api-football.com/register**, đăng ký bằng email (gói Free không cần thẻ).
2. Mở email xác nhận, bấm link kích hoạt, rồi đăng nhập dashboard.
3. Trong dashboard, mở mục tài khoản (**Account → My Access**). Key nằm ở đó, là một chuỗi chữ số dài.
4. Gói mặc định là Free. Mục **Subscription** cho biết gói và số request còn lại trong ngày.

Lưu ý:
- Đăng ký **trực tiếp ở api-football.com**, không qua RapidAPI. Key của RapidAPI dùng header và địa chỉ khác, code này không dùng được.
- **Không dán key vào chat, issue hay commit.** Nếu lỡ để lộ, tạo key mới trong dashboard.

## 2. Chạy trên máy

```bash
cp .env.example .env        # rồi mở .env, điền API_FOOTBALL_KEY=...
npm run api-football -- status
```

`status` in gói và số request đã dùng (lệnh này không tốn quota). Nếu báo lỗi key, kiểm tra lại bước 1.

## 3. Thêm một cầu thủ thật

Ví dụ với một tiền đạo ở Premier League (mã giải 39):

```bash
npm run api-football -- teams "Manchester City"                  # → mã CLB, vd 50
npm run api-football -- teams "Norway"                           # → mã đội tuyển (dòng national = true)
npm run api-football -- player Haaland --team 50 --season 2024   # → mã cầu thủ
npm run api-football -- add <mã cầu thủ> --seasons 2022-2024 --national <mã đội tuyển>
```

`add` tốn 1 request mỗi mùa, rồi tạo `src/data/players/<slug>.json`. Sau đó nạp file vào CSDL
(CSDL là nơi lưu chính — xem `docs/DATABASE.md`):

```bash
npm run db:seed -- --force
```

> **Đừng `add` đè lên 48 cầu thủ đã nhập từ Wikipedia** (Haaland, Kane…): file mới sẽ thay file cũ và
> trang web chỉ còn các mùa 2022–2024. Dùng `add` cho cầu thủ **mới**. Ghép số liệu API-Football vào
> cầu thủ đã có (lấy thêm kiến tạo, số phút) là việc cần làm riêng. File có sẵn `externalIds` (`apiFootball`, `apiFootballTeam`, `apiFootballNational`) và số liệu từng mùa, giải.

Sau đó mở file và **kiểm tra tay** những mục sau:
- `name`: tên hiển thị.
- `position`: API chỉ cho Attacker/Midfielder…, nên tool chỉ đoán.
- `foot`.
- Các mùa trước 2022: gói Free không có, cần nhập tay từ nguồn khác.
- Hat-trick và bàn đá phạt theo mùa: API không có, tool để 0.

Để nạp lại các mùa cho một cầu thủ đã có, dùng `npm run api-football -- backfill <slug> --seasons 2022-2024`. Lệnh này thay các dòng cùng mùa, đội và giải.

Muốn tra mã một giải, dùng `npm run api-football -- leagues "Copa del Rey"`.

## 4. Chạy thử cập nhật theo trận (gói Free)

Chọn một khoảng ngày nằm trong các mùa 2022–2024:

```bash
API_FOOTBALL_SEASONS=2022-2024 npm run data:update -- --provider api-football --since 2024-12-01 --until 2024-12-07 --dry-run
```

Mỗi CLB tốn 1–2 request cho danh sách trận, cộng 1 request cho mỗi trận đội đó đã đá. Cầu thủ cùng đội dùng chung các request này. Kết quả từng trận được lưu ở `pipeline/.cache/` (không commit), nên chạy lại không tốn thêm quota. Client tự giãn cách khoảng 6,5 giây giữa hai request để không vượt 10 request/phút. Nó dừng khi chạm `API_FOOTBALL_MAX_REQUESTS` (mặc định 90).

Bỏ `--dry-run` để ghi dữ liệu thật. Lưu ý: số liệu mùa từ `add` **đã bao gồm** các trận này. Nếu nạp theo trận cho cùng một mùa đã `add`, số sẽ bị cộng hai lần. Vì vậy chỉ dùng cập nhật theo trận cho **các trận sau** thời điểm nạp mùa.

Những trận sau sẽ bị giữ lại chờ duyệt (`pipeline/review/pending.json`):
- trận ở một giải mới đối với cầu thủ;
- trận của một CLB mới (cầu thủ vừa chuyển nhượng).

Giải chưa có trong bảng `KNOWN_LEAGUES` (`pipeline/providers/api-football/mapping.ts`) sẽ bị đoán loại theo tên và sinh cảnh báo. Thêm mã giải vào bảng đó để lần sau không phải đoán.

## 5. Cấu hình trên GitHub (khi đã có gói trả phí)

Vào Settings → Secrets and variables → Actions của repo:
- **Secret** `API_FOOTBALL_KEY`: key ở bước 1.
- **Variable** `DATA_PROVIDER` = `api-football`.
- (tuỳ chọn) **Variable** `API_FOOTBALL_MAX_REQUESTS`.

Với gói Free, **giữ `DATA_PROVIDER=demo`** (hoặc không đặt). Nếu đặt `api-football`, lần chạy hằng ngày sẽ hỏi mùa hiện tại và báo lỗi mỗi ngày. Để nạp dữ liệu 2022–2024 qua GitHub, chạy tay workflow (Run workflow) với `since`/`until` trong khoảng đó. Khi chạy kiểu này, đặt thêm variable `API_FOOTBALL_SEASONS=2022-2024`.

Khi đổi CLB (chuyển nhượng), cập nhật `apiFootballTeam` và `currentTeam` trong file cầu thủ.

## Phần đã kiểm chứng và chưa kiểm chứng

- Địa chỉ `https://v3.football.api-sports.io`, header `x-apisports-key`, việc `season` bắt buộc khi lọc theo đội và giới hạn mùa của gói Free: lấy theo tài liệu và thông báo lỗi công khai của API-Football.
- Tên trường trong `/fixtures/players` và `/players` (games.minutes, goals.total, penalty.scored, games.appearences…): theo tài liệu và các client mã nguồn mở. Test dùng phản hồi mẫu cùng dạng, **chưa chạy với key thật**. Lần chạy thật đầu tiên nên dùng `--dry-run` và so số với một nguồn khác.
