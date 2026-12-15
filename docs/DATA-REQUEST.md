# Yêu cầu dữ liệu giải đấu (đặc tả chuẩn để gửi người lấy dữ liệu)

Mục tiêu: lấy **lịch đấu / kết quả** và **bảng xếp hạng** của các giải dưới đây, xuất ra đúng hai file JSON bên dưới.
Người nhận dữ liệu chỉ cần chạy `npm run data:check-manual` để biết file có đạt chuẩn không.

## 1. Giải cần lấy (tên chuẩn, đúng chính tả, phân biệt hoa thường)
| Ưu tiên | `league` (dùng đúng chuỗi này) | Lịch | Bảng | Ghi chú |
|---|---|---|---|---|
| 1 | `MLS` | ✔ | ✔ (gộp hai miền hoặc làm hai bảng, xem §4) | Inter Miami (Messi) |
| 1 | `Saudi Pro League` | ✔ | ✔ | Al Nassr (Ronaldo) |
| 2 | `V.League 1` | ✔ | ✔ | |
| 2 | `V.League 2` | ✔ | ✔ | |
| 2 | `Vietnamese National Cup` (Cúp Quốc gia) | ✔ | ✘ | ghi tên vòng ở `round` |
| 2 | `Shopee Cup` | ✔ | nếu có vòng bảng | |
| 3 | `UEFA Europa League` | ✔ | ✔ (vòng league) | |
| 3 | `UEFA Conference League` | ✔ | ✔ (vòng league) | |
| 3 | `FA Cup` | ✔ | ✘ | ghi tên vòng ở `round` |
| 4 | `AFC Champions League Elite` | ✔ | ✔ | |
| 4 | `AFC Champions League Two` | ✔ | ✔ | |
| 4 | `FIFA U17 World Cup` | ✔ | nếu có vòng bảng | |

Đã có sẵn từ nguồn khác, không cần lấy: Premier League, La Liga, Serie A, Bundesliga, Ligue 1, UEFA Champions League,
Championship, Eredivisie, Primeira Liga, Campeonato Brasileiro Série A (xem `docs/FIXTURES.md`).

Phạm vi thời gian: **2 ngày vừa qua đến 14 ngày tới** (lịch), **hiện tại** (bảng). Không cần lịch sử.
Tần suất: lịch và kết quả mỗi ngày một lần; bảng sau mỗi vòng đấu.

## 2. File lịch đấu: `src/data/fixtures-manual.json`
```json
{
  "fixtures": [
    {
      "date": "2026-12-20T12:00:00Z",
      "league": "V.League 1",
      "round": "Regular Season - 12",
      "status": "NS",
      "venue": "Sân Hàng Đẫy",
      "home": { "name": "Hà Nội FC" },
      "away": { "name": "CAHN" }
    },
    {
      "date": "2026-12-13T11:00:00Z",
      "league": "V.League 1",
      "status": "FT",
      "home": { "name": "Hà Nội FC" },
      "away": { "name": "Thép Xanh Nam Định" },
      "goals": { "home": 2, "away": 1 }
    }
  ]
}
```
| Trường | Bắt buộc | Quy tắc |
|---|---|---|
| `date` | ✔ | Giờ **UTC**, ISO 8601, kết thúc bằng `Z`. Giờ Việt Nam trừ 7 (19:00 VN → `12:00:00Z`) |
| `league` | ✔ | Một chuỗi trong bảng §1, giống nhau ở mọi trận của giải |
| `status` | ✔ | `NS` chưa đá · `1H` `HT` `2H` `ET` `LIVE` đang đá · `FT` `AET` `PEN` đã xong · `PST` hoãn · `CANC` hủy |
| `home.name`, `away.name` | ✔ | Xem quy tắc tên đội §5 |
| `goals` `{home, away}` | khi đã/đang đá | Số nguyên ≥ 0. **Trận NS/PST/CANC không có `goals`** (không ghi 0-0). Trận FT/AET/PEN bắt buộc có |
| `round` | không | Vòng đấu, vd. `Regular Season - 12`, `Quarter-finals`, `Final`. Không có thì **bỏ trường** |
| `venue` | không | Tên sân. Không có thì **bỏ trường** |
| `home.logo`, `away.logo` | không | **Không lấy** (nhãn hiệu); để trống |

Không lấy trận chưa biết đối thủ ("TBD"). Mỗi (ngày + cặp đội) chỉ một dòng.

## 3. File bảng xếp hạng: `src/data/standings-manual.json`
```json
{
  "tables": {
    "V.League 1": {
      "season": "2026/2027",
      "rows": [
        { "pos": 1, "team": { "name": "Hà Nội FC" }, "played": 12, "won": 8, "draw": 2, "lost": 2,
          "gf": 24, "ga": 10, "gd": 14, "points": 26, "form": "WWDLW" }
      ]
    }
  }
}
```
| Trường | Quy tắc |
|---|---|
| khóa của `tables` | Tên giải chuẩn §1 |
| `season` | `2026/2027` (mùa vắt qua năm) hoặc `2026` (giải theo năm dương lịch) |
| `pos` | 1, 2, 3… liên tục, không nhảy, đã sắp theo thứ hạng thực tế của giải (kể cả luật phụ) |
| `played` = `won` + `draw` + `lost` | bắt buộc đúng |
| `gd` = `gf` − `ga` | bắt buộc đúng (có thể âm) |
| `points` | thường = 3·`won` + `draw`; **nếu đội bị trừ điểm thì ghi điểm thực tế** (checker chỉ cảnh báo) |
| `form` | 5 trận gần nhất, cũ → mới, chỉ gồm `W` `D` `L`; không có thì `""` |

Bảng nhiều nhóm (MLS hai miền, vòng bảng AFC): tạm **gộp một bảng** theo thứ hạng chung nếu giải có bảng chung;
nếu không thì làm mỗi miền một khóa riêng và báo lại để mình bổ sung tên giải/nhóm vào danh sách chuẩn.

## 4. Quy tắc chung
- Mã hóa UTF-8, giữ dấu tiếng Việt. JSON hợp lệ (không chú thích, không dấu phẩy thừa).
- **Thiếu ≠ 0.** Không có dữ liệu thì bỏ trường (hoặc bỏ cả dòng), không điền 0 hay chuỗi rỗng.
- Cùng một đội phải luôn có **cùng một tên** ở mọi lần cào và mọi giải.
- Mỗi lần cào ghi đè cả file (không nối thêm); file chỉ chứa dữ liệu của khoảng thời gian §1.

## 5. Tên đội
Dùng tên thông dụng, bỏ hậu tố pháp lý nếu có thể: `Hà Nội FC`, `Thép Xanh Nam Định`, `Inter Miami`, `Al Nassr`.
Checker coi `Hà Nội` và `Hà Nội FC` là **cùng một đội** (bỏ `FC`, `CF`, `SC`, `AC`, `AFC`, `CD`, `Club`, dấu và dấu câu khi so sánh).

## 6. Nguồn và pháp lý (người lấy dữ liệu chịu trách nhiệm)
- Chỉ lấy từ nguồn **cho phép** (API công khai, RSS, dữ liệu mở, hoặc có xin phép). Đọc `robots.txt` và điều khoản trước.
- Không lấy từ trang livescore/thể thao thương mại cấm cào. Không lấy logo, ảnh, bài viết.
- Giới hạn tốc độ ≤ 1 request/giây, đặt `User-Agent` nêu tên dự án, có cache.
- Ghi lại **tên nguồn** để mình hiện ở chân trang.

## 7. Kiểm tra và nạp vào site
```bash
npm run data:check-manual     # kiểm tra định dạng; có lỗi thì in đường dẫn và lý do, thoát mã 1
npm run data:merge-manual     # gộp vào src/data/fixtures.json và standings.json (chỉ chạy khi không có lỗi)
```
Trận nhập tay trùng (ngày + cặp đội) với dữ liệu từ API thì bản nhập tay thắng; bảng nhập tay thay bảng cùng giải.
Chân trang hiện "Nhập tay" khi dữ liệu chỉ đến từ các file này.
