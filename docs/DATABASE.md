# CSDL

## Vì sao có CSDL

Web không bao giờ gọi sang bên thứ 3 khi người xem mở trang: dữ liệu nằm trong CSDL của mình và được
xuất ra file tĩnh. Bên thứ 3 (Wikipedia, API-Football) chỉ được hỏi khi **nhập ban đầu** và trong
**lần cập nhật hằng ngày**, và chỉ hỏi những gì có thể đã thay đổi:

- Cầu thủ đã giải nghệ (`players.status = 'retired'`) không được hỏi lại (trừ khi chạy `--force`).
- Trang Wikipedia đã nhập được hỏi kèm `If-Modified-Since`; chưa đổi thì Wikipedia trả `304` rỗng.
- Mỗi lần số liệu thay đổi đều ghi vào `update_log` (số cũ → số mới, nguồn nào).

```
Wikipedia / API-Football ──(nhập ban đầu + hằng ngày, chỉ trang đã đổi)──▶ CSDL Postgres
                                                                         │ npm run db:export
                                                                         ▼
                                                       src/data/players/*.json ──▶ web tĩnh
```

## Bảng (đã chuẩn hóa — migration `0003_normalize.sql`)

Mỗi thực thể chỉ lưu **một lần**; dòng thống kê chỉ giữ khóa tham chiếu và con số. Ví dụ "Barcelona"
là một dòng trong `teams`, 354 dòng thống kê trỏ tới nó — đổi tên hay gộp đội chỉ sửa một chỗ.

```mermaid
erDiagram
  countries ||--o{ players : "quốc tịch"
  countries ||--o{ teams : "đội tuyển / quốc gia của CLB"
  positions ||--o{ players : ""
  teams ||--o{ players : "CLB hiện tại"
  teams ||--o{ teams : "đội B → đội chính"
  competition_types ||--o{ competitions : ""
  sources ||--o{ player_external_ids : ""
  sources ||--o{ player_sources : ""
  sources ||--o{ player_season_stats : ""
  sources ||--o{ team_external_ids : ""
  players ||--o{ player_external_ids : "mã ở từng nguồn"
  players ||--|| player_sources : "nguồn chính"
  players ||--o{ player_season_stats : ""
  teams ||--o{ player_season_stats : ""
  competitions ||--o{ player_season_stats : ""
  teams ||--o{ team_external_ids : ""
  players ||--o{ source_pages : ""
  players ||--o{ change_log : ""
```

| Bảng | Nội dung |
|---|---|
| `positions`, `competition_types` | Bảng tra cứu. Thêm vị trí / loại giải = thêm một dòng, không cần đổi cấu trúc |
| `countries` | Mã quốc gia (ISO, hoặc GB-ENG…) |
| `sources` | Nhà cung cấp dữ liệu: `wikipedia`, `apiFootball`, `demo`, `manual` |
| `teams` | CLB và đội tuyển, mỗi đội một dòng. `is_reserve` (đội B/đội trẻ) là thuộc tính của đội |
| `team_external_ids` | Mã đội ở từng nguồn (để khớp đội khi nhập từ API) |
| `competitions` | Giải đấu, mỗi giải một dòng, gắn loại giải |
| `players` | Cầu thủ; `status` active/retired; khóa ngoài tới quốc gia, vị trí, CLB hiện tại |
| `player_external_ids` | Mã cầu thủ ở từng nguồn; **duy nhất theo nguồn** — tra "mã API-Football 154 là ai" bằng index |
| `player_sources` | Nguồn chính của cầu thủ (bộ số liệu nào được hiển thị), ghi chú, ngày số liệu |
| `player_season_stats` | Thống kê: khóa cầu thủ / nguồn / đội / giải + mùa (`season_start`, `season_end`) + con số. Thiếu = `NULL` |
| `source_pages` | Phiên bản trang nguồn đã nhập (để không tải lại trang chưa đổi) |
| `change_log` | Nhật ký: ai ghi (`actor`), bộ số liệu nào, số cũ → số mới |
| view `player_season_rows` | Ghép lại thành dạng phẳng như file JSON |

Cấu trúc nằm ở `db/migrations/*.sql` — SQL Postgres chuẩn, chạy giống nhau trên PGlite, Postgres cài máy,
Supabase và Neon. Muốn đổi cấu trúc: thêm file mới (số tiếp theo, vd. `0006_….sql`), không sửa file cũ (CSDL đang chạy
đã áp file cũ rồi). `0003` tự chuyển dữ liệu từ cấu trúc cũ sang. `0005` thêm `players.death_date`
(trình nhập Wikipedia đọc từ infobox; web hiện "1927–2006 †" thay cho tuổi). `0006` thêm `players.honours` (jsonb: số danh hiệu đếm từ mục
"Honours" — xem `scripts/wiki-honours.mjs`; null = nguồn không có mục này) và `players.height_cm`. `0007` thêm bảng `json_sync`: mã băm nội dung từng file JSON
lần cuối seed/export, để `db:seed` biết file nào vừa đổi từ git.

**Ràng buộc CSDL tự giữ** (dữ liệu sai bị từ chối ngay khi ghi, không chờ tới lúc build):
- Khóa ngoài: không có dòng thống kê trỏ tới đội / giải / cầu thủ không tồn tại.
- Một mã ngoài chỉ thuộc một cầu thủ trong mỗi nguồn.
- Giải `intl_*` chỉ đi với đội tuyển (trigger), số không âm, `starts ≤ apps`, bàn pen + đá phạt ≤ tổng bàn.
- Cờ đội B mâu thuẫn với CSDL → từ chối cả lần lưu, không âm thầm sửa dữ liệu của cầu thủ khác.

**Nhiều nguồn cùng tồn tại:** mỗi nguồn có bộ dòng thống kê riêng (`source_code`). Khi thêm API-Football,
số liệu Wikipedia vẫn giữ để đối chiếu; `player_sources` quyết định bộ nào lên web.

**Việc tiếp theo khi mở rộng** (cấu trúc đã sẵn chỗ): gộp các tên khác nhau của cùng một đội
("Vancouver Whitecaps" / "Vancouver Whitecaps FC"); nối đội B với đội chính (`parent_team_id`); điền
`team_external_ids` khi nhập từ API-Football; thay tên giải chung chung của Wikipedia ("National cup")
bằng giải thật khi có nguồn chi tiết hơn.

## Danh mục API-Football (migration `0004_catalog.sql`)

Các bảng `af_*` là lớp "staging". Dữ liệu giữ đúng như API-Football trả về, khóa là mã của API, và không hiển thị trực tiếp trên web.

| Bảng | Nội dung |
|---|---|
| `af_leagues`, `af_teams` | giải, đội (tên, quốc gia, năm thành lập, sân) |
| `af_league_teams` | đội nào đá giải nào, mùa nào |
| `af_players` | cầu thủ (tên, ngày sinh, quốc tịch, chiều cao) |
| `af_player_stats` | cầu thủ × mùa × đội × giải: trận, đá chính, phút, bàn, kiến tạo, pen, điểm. Số thiếu để null |
| `af_jobs` | việc thu thập đã xong, để chạy tiếp hôm sau |

Số liệu bổ sung đã ghép vào cầu thủ của site nằm ở `player_season_stats` với `source_code = 'apiFootball'`
(nguồn phụ). Khi ghi một cầu thủ, `savePlayer` ghép lại các trường bổ sung từ nguồn phụ, theo quy tắc trong
`db/overlay.ts`. Đội của API được nối với đội trong CSDL qua `team_external_ids`.

## Chạy local — không cần tài khoản

Mặc định (không đặt `DATABASE_URL`) dùng **PGlite**: Postgres chạy ngay trong Node, lưu ở `.data/pglite`.

```bash
npm install
npm run db:seed          # nạp các cầu thủ từ src/data/players/*.json (đồng bộ: thêm người mới, nạp lại người có file JSON đã đổi kể từ lần seed/export trước; file không đổi thì giữ bản trong CSDL)
npm run data:wikipedia   # cập nhật từ Wikipedia
npm run db:export        # xuất ra JSON cho web
npm run dev
```

Xem nhật ký: `npm run db:log`. Xóa làm lại từ đầu: xóa thư mục `.data/pglite`.

### Postgres thật trên máy (tùy chọn, cần Docker)

```bash
docker run -d --name cp-postgres -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:17
export DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres
npm run db:migrate && npm run db:seed
```

Hoặc giả lập Supabase đầy đủ: `npx supabase init && npx supabase start` (cần Docker), rồi đặt
`DATABASE_URL` theo chuỗi `DB URL` mà lệnh in ra.

## Chuyển lên Supabase (khi đã test xong ở local)

1. Tạo project trên supabase.com → **Connect** → lấy chuỗi kết nối *Transaction pooler* (cổng 6543).
2. **Không dán chuỗi này vào chat hay commit vào git.** Đặt nó làm secret `DATABASE_URL` ở
   GitHub → Settings → Secrets and variables → Actions (và trong `.env` trên máy bạn — `.env` đã được gitignore).
3. Chạy một lần: `npm run db:migrate && npm run db:seed` — tạo bảng và nạp dữ liệu hiện có.

Từ đó workflow hằng ngày tự dùng Supabase. Chưa có secret thì workflow dùng PGlite và giữ CSDL
giữa các lần chạy bằng cache của GitHub Actions.

## Test

`npm test` chạy cả `db/db.test.ts` trên PGlite trong bộ nhớ: khứ hồi JSON → CSDL → JSON giữ nguyên
từng byte cho mọi cầu thủ, số liệu thiếu vẫn là thiếu, dữ liệu sai schema bị từ chối, nhật ký ghi đúng.

## Sao lưu và khôi phục

```bash
npm run db:backup                         # → backup/db-backup.json.gz (mọi bảng, nén)
npm run db:restore -- backup/db-backup.json.gz   # GHI ĐÈ CSDL hiện tại, rồi:
npm run db:export
```

File sao lưu chứa cả những thứ không có trong `src/data/players/*.json`: tiến độ `enrich`/`harvest` (bảng `af_jobs`,
để không tốn lại quota), số liệu gốc và danh mục API-Football, nhật ký thay đổi. Thư mục `backup/` bị git bỏ qua vì
repo công khai mà số liệu gốc API-Football không nên đăng lại; cất file ở chỗ riêng (iCloud, USB, repo riêng tư).
Key API trong `.env` không nằm trong bản sao lưu — lưu riêng.
