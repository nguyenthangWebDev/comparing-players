# comparing-players

Chọn 2 cầu thủ bóng đá bất kỳ và so sánh thống kê đối đầu (lấy cảm hứng từ messivsronaldo.app).

> ⚠ Dữ liệu trong `src/data/players/` hiện là **dữ liệu minh họa của cầu thủ hư cấu**, được sinh bởi `scripts/generate-demo-data.mjs`.

## Tính năng
- **3 ngôn ngữ**: English (mặc định), tiếng Việt, Español (`/en/`, `/vi/`, `/es/`)
- **Cập nhật hằng ngày** tự động (GitHub Actions), có kiểm tra bất thường và hàng chờ duyệt
- Trang chủ: tìm cầu thủ (gõ không dấu), cặp nổi bật, trận gần đây, bảng xếp hạng
- So sánh **mọi cặp** cầu thủ: `/compare/<a>-vs-<b>/`
- Bộ lọc: CLB / đội tuyển, loại giải, tính giao hữu, **cùng độ tuổi**
- Biểu đồ bàn thắng cộng dồn theo tuổi, bảng chi tiết theo mùa
- Bộ lọc nằm trong URL, sao chép link là chia sẻ đúng góc nhìn
- HTML tĩnh, SEO (canonical, Open Graph, JSON-LD, sitemap), giao diện sáng/tối

## Chạy

Cần Node.js 22 trở lên. Không cần cài CSDL hay tạo tài khoản nào:

```bash
npm install
npm run local      # chuẩn bị CSDL local (.data/pglite) rồi mở web ở http://localhost:4321
```

Các lệnh khác:

```bash
npm run dev        # http://localhost:4321
npm test           # unit test bộ tính toán
npm run check      # kiểm tra kiểu TypeScript
npm run build      # xuất trang tĩnh ra dist/
npm run db:seed      # nạp/đồng bộ src/data/players/*.json vào CSDL local (.data/pglite) — chạy lại sau mỗi lần git pull
npm run data:wikipedia  # cập nhật từ Wikipedia vào CSDL (chỉ trang đã đổi)
npm run db:export    # CSDL → src/data/players/*.json cho web
npm run db:log       # xem nhật ký cập nhật
npm run data:update  # nạp các trận mới (mặc định nguồn giả lập "demo")
npm run build:preview  # bản dùng đường dẫn tương đối (chạy dưới đường dẫn con bất kỳ) → dist-preview/
```

## Dữ liệu và CSDL
CSDL Postgres là nơi lưu chính; `src/data/players/*.json` là bản xuất ra cho web dựng tĩnh. Chạy local
không cần cài gì và không cần tài khoản (PGlite); khi có `DATABASE_URL` thì dùng Postgres/Supabase thật.
Chi tiết: [`docs/DATABASE.md`](docs/DATABASE.md).

## Thêm cầu thủ
Thêm tên trang Wikipedia vào `scripts/wikipedia-players.json`, rồi `npm run data:wikipedia && npm run db:export`.
Trình nhập đối chiếu tổng của bảng; trang không khớp sẽ bị bỏ qua và báo lại.
Cặp nổi bật (trang dựng sẵn) nằm trong `src/data/featured.json`; mọi cặp khác mở qua `/compare/?a=…&b=…`.

## Cập nhật dữ liệu
- Workflow `.github/workflows/daily-update.yml` chạy lúc 04:23 UTC mỗi ngày (cần nằm trên nhánh mặc định), hoặc bấm chạy tay trong tab Actions.
- Trận bất thường bị giữ trong `pipeline/review/pending.json`; duyệt bằng `npm run data:update -- --approve <mã trận>`.
- Sửa số liệu sai của nguồn: thêm vào `src/data/overrides.json`.
- Dùng nguồn thật API-Football: hướng dẫn đăng ký và cấu hình ở [`docs/API-FOOTBALL.md`](docs/API-FOOTBALL.md).
  Công cụ tra mã / thêm cầu thủ: `npm run api-football -- help`.

## Thêm ngôn ngữ
Tạo `src/i18n/<mã>.ts` theo kiểu `Dict` (thiếu khóa là báo lỗi), thêm mã vào `LOCALES` trong `src/i18n/index.ts`.

Thiết kế chi tiết, quy ước tính toán và lộ trình: [docs/DESIGN.md](docs/DESIGN.md).
