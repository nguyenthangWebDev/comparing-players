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

## Đã kiểm chứng với key thật (10/12/2026, gói Free)

Đối chiếu Haaland mùa 2024 (`add 1100 --seasons 2024 --national 1090 --dry-run`) với Wikipedia:

| | API-Football | Wikipedia | |
|---|---|---|---|
| Premier League 2024-25 | 32 trận (31 đá chính + 1 vào sân), 22 bàn | 31 trận, 22 bàn | hai nguồn đếm lệch 1 trận |
| FA Cup | 3 trận, 1 bàn | 3 trận, 1 bàn | khớp |
| Champions League | 10 trận, 8 bàn | 9 trận, 8 bàn | lệch 1 trận |
| Siêu cúp, Club World Cup | không có số liệu cầu thủ | 5 trận, 3 bàn | API thiếu |
| Đội tuyển năm 2024 | 10 trận, 11 bàn | 10 trận, 11 bàn | khớp (sau khi sửa lỗi bên dưới) |

- Địa chỉ, header `x-apisports-key`, tên trường (`games.appearences`, `games.lineups`, `games.minutes`,
  `goals.total`, `goals.assists`, `penalty.scored`) đúng như code đọc.
- **Đã sửa:** với đội tuyển, "mùa" của API là chu kỳ giải (vòng loại World Cup 2026 ở châu Âu mang nhãn
  2024 nhưng đá năm 2025). Code giờ hỏi thêm lịch thi đấu đội tuyển (1 request mỗi mùa) để lấy năm thật;
  giải có trận trải qua nhiều năm thì bỏ dòng đó và báo lại, vì số tổng mùa không tách theo năm được.
- **Đã sửa:** API không có bàn đá phạt và hat-trick → để trống (hiện "—") thay vì ghi 0.
- Kết luận: API-Football mạnh ở kiến tạo / số phút / đá chính, nhưng thiếu siêu cúp & Club World Cup
  và đếm số trận hơi khác Wikipedia. Nên dùng Wikipedia làm nguồn số trận/bàn, API-Football để bổ sung
  kiến tạo và số phút.

Chạy trong môi trường có proxy (như máy chủ của Claude), Node cần `NODE_USE_ENV_PROXY=1` mới đi qua proxy.
Trên máy bạn thì không cần.
