# comparing-players

Chọn 2 cầu thủ bóng đá bất kỳ và so sánh thống kê đối đầu (lấy cảm hứng từ messivsronaldo.app).

> ⚠ Dữ liệu trong `src/data/players/` hiện là **dữ liệu minh họa của cầu thủ hư cấu**, được sinh bởi `scripts/generate-demo-data.mjs`.

## Tính năng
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
npm run build:preview  # bản dùng đường dẫn tương đối (chạy dưới đường dẫn con bất kỳ) → dist-preview/
```

## Thêm cầu thủ
Tạo `src/data/players/<slug>.json` theo schema trong `src/lib/schema.ts`. Build sẽ báo lỗi nếu dữ liệu sai.
Các trang so sánh với mọi cầu thủ khác sẽ tự sinh.

Thiết kế chi tiết, quy ước tính toán và lộ trình: [docs/DESIGN.md](docs/DESIGN.md).
