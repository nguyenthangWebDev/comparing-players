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

## Bảng

| Bảng | Nội dung |
|---|---|
| `players` | Thông tin cầu thủ, `status` (active/retired), `external_ids`, `data_source` |
| `season_rows` | Thống kê theo mùa / đội / giải. Số liệu nguồn không có = `NULL`, không phải 0 |
| `source_revisions` | Phiên bản trang nguồn đã nhập (thời điểm sửa cuối, trang đích sau chuyển hướng) |
| `update_log` | Nhật ký thay đổi |
| `schema_migrations` | Các file migration đã áp |

Cấu trúc nằm ở `db/migrations/*.sql` — SQL Postgres chuẩn, chạy giống nhau trên PGlite, Postgres
cài máy, Supabase và Neon. Muốn đổi cấu trúc: thêm file mới `0003_….sql`, không sửa file cũ.

## Chạy local — không cần tài khoản

Mặc định (không đặt `DATABASE_URL`) dùng **PGlite**: Postgres chạy ngay trong Node, lưu ở `.data/pglite`.

```bash
npm install
npm run db:seed          # nạp 48 cầu thủ từ src/data/players/*.json (chỉ khi CSDL còn trống)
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
