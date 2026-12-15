# Thiết kế: So Sánh Cầu Thủ

Dự án lấy cảm hứng từ messivsronaldo.app nhưng mở rộng sang **2 cầu thủ bất kỳ**.

## 1. Bài học từ messivsronaldo.app

| Trang gốc làm tốt | Chúng ta giữ lại |
|---|---|
| Trang tĩnh (Gatsby), tải nhanh, tốt cho SEO | Astro sinh HTML tĩnh; số liệu nằm sẵn trong HTML |
| Mỗi mùa / năm / giải là một URL riêng → nhiều từ khóa dài | Mỗi **cặp** cầu thủ là một URL; mỗi cầu thủ có trang hồ sơ |
| Ghi rõ quy ước ("không tính giao hữu") | Quy ước hiển thị trên trang và ở `/about/` |
| Chia nhỏ: CLB, đội tuyển, VĐQG, C1, World Cup, theo mùa | Bộ lọc kết hợp được, không cần trang riêng cho từng kiểu |

| Hạn chế của trang gốc | Cách chúng ta làm tốt hơn |
|---|---|
| Chỉ có Messi vs Ronaldo | Chọn 2 cầu thủ bất kỳ, URL chuẩn `/compare/a-vs-b/` |
| Muốn xem góc nhìn khác phải chuyển trang | Bộ lọc tức thì: phạm vi × giải × giao hữu × độ tuổi |
| Không so sánh được cầu thủ trẻ với cầu thủ đã giải nghệ | **Cùng độ tuổi**: chỉ tính đến tuổi hiện tại của người trẻ hơn |
| Không có biểu đồ tiến độ theo thời gian | Biểu đồ **bàn thắng cộng dồn theo tuổi** |
| Link chỉ dẫn tới trang, không giữ bộ lọc | Mọi trạng thái nằm trong query string → **chia sẻ đúng góc nhìn** |
| Số liệu khác nhau giữa các trang | Mọi con số tính từ **một nguồn duy nhất** (dữ liệu theo mùa × giải) |
| Chỉ tiếng Anh | Tiếng Việt, tiếng Anh, tiếng Tây Ban Nha (`/vi/`, `/en/`, `/es/`) |
| Cập nhật thủ công | Luồng cập nhật tự động mỗi ngày, có kiểm tra và hàng chờ duyệt |

## 2. Kiến trúc

```
src/
  data/players/*.json     Dữ liệu — 1 file / cầu thủ, kiểm tra schema lúc build
  data/matches/*.json     Nhật ký trận do luồng cập nhật ghi
  data/meta.json          Lần cập nhật gần nhất, nguồn, ngày đã nạp tới
  data/featured.json      Cặp nổi bật trên trang chủ
  data/overrides.json     Sửa tay số liệu của nguồn
  lib/schema.ts           Schema zod (nguồn sự thật về cấu trúc dữ liệu)
  lib/stats.ts            Bộ tính toán thuần TS: lọc, tổng hợp, chỉ số, theo tuổi
  lib/pairs.ts            URL cặp chuẩn hóa
  lib/url-state.ts        Bộ lọc ↔ query string
  components/             Preact islands: CompareView, CumulativeChart, PlayerPicker, SeasonTable
  pages/[lang]/           /vi|en|es/ + compare/[pair]/, players/, players/[slug]/, about/
  pages/index.astro       "/" → chuyển tới ngôn ngữ phù hợp
  i18n/                   vi.ts (gốc), en.ts, es.ts + công cụ Intl
pipeline/
  update.ts               Chạy cập nhật: lấy → kiểm tra → giữ bất thường → cộng dồn → ghi
  merge.ts, anomalies.ts  Logic thuần, có test
  providers/              demo (giả lập), api-football/ (client, ánh xạ, provider), thêm nguồn mới ở đây
  review/pending.json     Trận bị giữ chờ duyệt
.github/workflows/        ci.yml (test + build), daily-update.yml (cron hằng ngày)
```

- **Astro** sinh HTML tĩnh: số liệu mặc định được render sẵn (SEO, chia sẻ link có preview).
- **Preact island** (~10 KB) hydrate trang so sánh; cùng một `stats.ts` chạy lúc build và trên trình duyệt → không bao giờ lệch số.
- Không có backend ở giai đoạn này: deploy được lên bất kỳ CDN tĩnh nào (Cloudflare Pages, Netlify, Vercel, GitHub Pages).

## 3. Mô hình dữ liệu

Đơn vị nhỏ nhất là **dòng mùa**: 1 cầu thủ × 1 mùa × 1 đội × 1 giải.

```jsonc
{
  "season": "2019-2020",        // hoặc "2019" (mùa theo năm / đội tuyển)
  "team": "Valdora CF",
  "teamType": "club",            // club | national
  "competitionType": "league",   // league, domestic_cup, continental, intl_tournament, ...
  "competition": "Liga Valdora",
  "apps": 34, "starts": 30, "minutes": 2800,
  "goals": 25, "assists": 10, "penaltyGoals": 4, "freeKickGoals": 1, "hatTricks": 2,
  "xg": 22.1, "xa": 8.4          // không bắt buộc; thiếu thì để trống, KHÔNG ghi 0
}
```

Vì sao không lưu theo từng trận ngay từ đầu? Dữ liệu theo mùa dễ thu thập và kiểm chứng hơn nhiều. Schema vẫn để ngỏ đường nâng cấp:
khi có dữ liệu theo trận, thêm `matches[]` và cho `stats.ts` tổng hợp từ trận — giao diện không phải đổi.

Ràng buộc kiểm tra lúc build: `starts ≤ apps`, `penaltyGoals + freeKickGoals ≤ goals`,
giải `intl_*` chỉ đi với đội tuyển, định dạng mùa/ngày hợp lệ.

## 3b. Đa ngôn ngữ

- URL: `/<lang>/...` cho mọi trang; `/` đọc lựa chọn ngôn ngữ đã lưu, nếu chưa có thì vào tiếng Anh (`DEFAULT_LANG = 'en'`).
- `hreflang` cho cả 3 ngôn ngữ + `x-default`, `og:locale`, `<html lang>`.
- Chuỗi giao diện: `src/i18n/vi.ts` là gốc; `en.ts`, `es.ts` có kiểu `Dict` nên **thiếu khóa là build lỗi**.
  Số nhiều viết `"{n} goal|{n} goals"`, chọn bằng `Intl.PluralRules`.
- Dữ liệu **không chứa chữ của ngôn ngữ nào**: quốc tịch/đội tuyển là mã ISO (`PT`), vị trí là mã (`FW`);
  tên hiển thị do `Intl.DisplayNames` và từ điển. Tên CLB và giải là tên riêng, giữ nguyên.
- Số, ngày theo `Intl` (`1.234` / `0,61` cho vi và es; `1,234` / `0.61` cho en).
- Thêm ngôn ngữ: tạo `src/i18n/<mã>.ts`, thêm vào `LOCALES` — mọi trang tự sinh.
- Khi có nhiều ngôn ngữ hơn: đưa chuỗi lên Crowdin/Tolgee/Weblate (máy dịch trước, người duyệt sau).

## 3c. Cập nhật hằng ngày

```
GitHub Actions cron 04:23 UTC
  → pipeline/update.ts: lấy trận đã kết thúc từ (coveredUntil + 1) tới hôm qua
  → kiểm tra schema (sai → báo lỗi, job đỏ)
  → áp overrides.json (sửa tay)
  → kiểm tra bất thường: ≥ 6 bàn, > 125 phút, ngày tương lai, đội mới (chuyển nhượng?), sai định dạng mùa…
      → giữ trong pipeline/review/pending.json, hiện cảnh báo; duyệt bằng --approve <id>
  → cộng dồn vào dòng mùa (idempotent; nguồn sửa số liệu → chỉ áp phần chênh lệch)
  → npm test + npm run build (dữ liệu sai → không commit)
  → commit lên main → hosting tự deploy
```

- Đổi nguồn: đặt biến `DATA_PROVIDER` (Settings → Secrets and variables → Actions), thêm secret API key.
- `providers/api-football/` đã hoàn thiện và có test với phản hồi mẫu; **chưa chạy với key thật**.
  Đăng ký, cấu hình và giới hạn của gói Free: xem `docs/API-FOOTBALL.md`.
- Giải chưa từng có với cầu thủ (có thể bị xếp loại sai) luôn bị giữ chờ duyệt.
- Lịch chạy chỉ hoạt động khi workflow nằm trên nhánh mặc định.

## 4. Quy ước tính toán

- Mặc định loại trận giao hữu.
- Mùa kiểu châu Âu bắt đầu 1/8, kết thúc 30/6; mùa theo năm từ 1/1 đến 31/12.
- **Cùng độ tuổi**: giữ các mùa bắt đầu trước sinh nhật thứ `N+1`, với `N` = tuổi hiện tại của người trẻ hơn. Đây là xấp xỉ theo mùa; cần dữ liệu theo trận để chính xác tới từng ngày.
- xG/xA chỉ tổng hợp khi mọi dòng đều có; thiếu thì hiển thị "—".
- "Thắng/hòa" so sánh theo giá trị đã làm tròn như hiển thị; "Phút/bàn" thấp hơn là tốt hơn.

## 5. Giao diện & biểu đồ

- Màu cố định theo **bên**: trái = xanh dương, phải = cam (cặp màu an toàn cho người mù màu, có bản riêng cho nền tối). Đổi bên thì màu đi theo vị trí, chữ luôn dùng màu chữ thường.
- Hàng chỉ số: giá trị hai bên + thanh hai chiều; bên thua mờ đi; người thắng in đậm.
- Biểu đồ đường cộng dồn: nhãn trực tiếp ở cuối đường, có chú giải, đường dọc + tooltip khi rê chuột.
- Bảng theo mùa đóng vai trò "xem dạng bảng" cho người không đọc biểu đồ.
- Sáng/tối theo hệ điều hành, có nút chuyển và nhớ lựa chọn.

## 6. Mở rộng quy mô

Số cặp = n(n−1)/2: 100 cầu thủ → 4.950 trang (vẫn ổn), 1.000 cầu thủ → ~500.000 trang (không ổn).
Khi lớn:
1. Chỉ sinh sẵn các cặp phổ biến (theo lượt tìm kiếm/analytics).
2. Các cặp còn lại render theo yêu cầu (Astro server output + cache CDN), hoặc một trang `/compare/?a=..&b=..` noindex.
3. Chuyển dữ liệu từ JSON sang SQLite/Postgres khi cần truy vấn theo trận.

## 7. Dữ liệu thật: nguồn & pháp lý

- Dữ liệu của Opta, StatsPerform, FBref, Sofascore... **có bản quyền**: không cào về để đăng lại.
- Cách an toàn: nhập tay từ nguồn công khai và tự kiểm chứng; hoặc mua API có giấy phép (API-Football, Sportmonks, ...).
- Mỗi cầu thủ có `dataSource` (loại, ghi chú, url, ngày cập nhật) và hiển thị trên trang.
- Không dùng ảnh hay logo CLB khi chưa có quyền.

## 8. Lộ trình

**Giai đoạn 1 — MVP (bản khung hiện tại)**
- [x] Schema + kiểm tra dữ liệu, bộ tính toán có test
- [x] Trang so sánh mọi cặp, bộ lọc, cùng độ tuổi, biểu đồ, bảng theo mùa, link chia sẻ
- [x] Trang hồ sơ cầu thủ, SEO (canonical, OG, JSON-LD, sitemap)
- [ ] Dữ liệu thật cho 10–20 cầu thủ hàng đầu
- [ ] Tên miền + deploy, cập nhật `site` trong `astro.config.mjs` và `public/robots.txt`

**Giai đoạn 2 — Tăng trưởng**
- [ ] Ảnh OG riêng cho mỗi cặp (satori → PNG) để chia sẻ mạng xã hội đẹp
- [x] Tìm kiếm cầu thủ (combobox, không phân biệt dấu)
- [x] Tiếng Anh, tiếng Tây Ban Nha + `hreflang`
- [x] Trang chủ mới: cặp nổi bật, trận gần đây, bảng xếp hạng, thời điểm cập nhật
- [x] Luồng cập nhật hằng ngày (nguồn giả lập) + CI
- [ ] Nối nguồn dữ liệu thật (API có giấy phép) và nhập 10–20 cầu thủ đầu tiên
- [ ] Cặp nổi bật theo lượt xem thật (analytics) thay cho danh sách biên tập
- [ ] Danh hiệu cá nhân & tập thể (Quả bóng vàng, vô địch...)
- [ ] Trang "kỷ lục" và bài viết để kéo SEO
- [ ] Script nhập CSV → JSON có kiểm tra
- [ ] Thêm ngôn ngữ: pt, fr, ar (giao diện phải sang trái), id, th

**Giai đoạn 3 — Khác biệt**
- [ ] Dữ liệu theo trận: so sánh theo đối thủ, trận lớn, sân nhà/khách, độ tuổi chính xác
- [ ] So sánh 3–4 cầu thủ
- [ ] Bình chọn của người xem cho từng cặp
- [ ] Nhúng widget so sánh vào blog/báo
