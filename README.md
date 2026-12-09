# comparing-players

Chọn 2 cầu thủ bóng đá bất kỳ và so sánh thống kê đối đầu (lấy cảm hứng từ messivsronaldo.app).

> ⚠ Dữ liệu trong `src/data/players/` hiện là **dữ liệu minh họa của cầu thủ hư cấu**, được sinh bởi `scripts/generate-demo-data.mjs`.

## Tính năng
- **3 ngôn ngữ**: tiếng Việt, English, Español (`/vi/`, `/en/`, `/es/`)
- **Cập nhật hằng ngày** tự động (GitHub Actions), có kiểm tra bất thường và hàng chờ duyệt
- Trang chủ: tìm cầu thủ (gõ không dấu), cặp nổi bật, trận gần đây, bảng xếp hạng
- So sánh **mọi cặp** cầu thủ: `/compare/<a>-vs-<b>/`
- Bộ lọc: CLB / đội tuyển, loại giải, tính giao hữu, **cùng độ tuổi**
- Biểu đồ bàn thắng cộng dồn theo tuổi, bảng chi tiết theo mùa
- Bộ lọc nằm trong URL, sao chép link là chia sẻ đúng góc nhìn
- HTML tĩnh, SEO (canonical, Open Graph, JSON-LD, sitemap), giao diện sáng/tối

## Chạy

```bash
npm install
npm run dev        # http://localhost:4321
npm test           # unit test bộ tính toán
npm run check      # kiểm tra kiểu TypeScript
npm run build      # xuất trang tĩnh ra dist/
npm run data:update  # nạp các trận mới (mặc định nguồn giả lập "demo")
npm run build:preview  # bản dùng đường dẫn tương đối (chạy dưới đường dẫn con bất kỳ) → dist-preview/
```

## Thêm cầu thủ
Tạo `src/data/players/<slug>.json` theo schema trong `src/lib/schema.ts`. Build sẽ báo lỗi nếu dữ liệu sai.
Các trang so sánh với mọi cầu thủ khác sẽ tự sinh.

## Cập nhật dữ liệu
- Workflow `.github/workflows/daily-update.yml` chạy lúc 04:23 UTC mỗi ngày (cần nằm trên nhánh mặc định), hoặc bấm chạy tay trong tab Actions.
- Trận bất thường bị giữ trong `pipeline/review/pending.json`; duyệt bằng `npm run data:update -- --approve <mã trận>`.
- Sửa số liệu sai của nguồn: thêm vào `src/data/overrides.json`.
- Dùng nguồn thật: đặt biến `DATA_PROVIDER=api-football` và secret `API_FOOTBALL_KEY` trong Settings → Secrets and variables → Actions (bộ chuyển đổi hiện là khung, cần kiểm tra với API thật).

## Thêm ngôn ngữ
Tạo `src/i18n/<mã>.ts` theo kiểu `Dict` (thiếu khóa là báo lỗi), thêm mã vào `LOCALES` trong `src/i18n/index.ts`.

Thiết kế chi tiết, quy ước tính toán và lộ trình: [docs/DESIGN.md](docs/DESIGN.md).
