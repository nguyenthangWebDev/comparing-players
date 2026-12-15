# Bản đồ nhiệt (StatsBomb Open Data)

Nguồn: **StatsBomb Open Data** — https://github.com/statsbomb/open-data (toạ độ từng pha bóng của các trận nam được công bố miễn phí).
Wikipedia và API-Football không có dữ liệu vị trí nên không dùng được cho tính năng này.

## Điều kiện sử dụng (LICENSE.pdf của StatsBomb)
- **Phi thương mại:** không quảng cáo, không bán, không thu phí liên quan tới dữ liệu hay phân tích từ dữ liệu này. Chủ site đã xác nhận site phi thương mại.
- **Ghi nguồn kèm logo StatsBomb** ở chỗ hiển thị. Logo chính thức tải ở https://statsbomb.com/media-pack/ rồi đặt vào
  `public/statsbomb-logo.svg` (hoặc `.png` — đổi đuôi trong `HeatmapPanel.tsx`). Chưa có file thì site ghi tên "StatsBomb" bằng chữ, kèm liên kết.
- **Không đăng lại dữ liệu gốc.** Dữ liệu gốc chỉ nằm ở `.cache/statsbomb/` (git bỏ qua). Thứ được commit là lưới đếm đã gộp
  (`src/data/heatmaps/<slug>.json`), không có từng pha bóng.
- StatsBomb đề nghị người dùng đăng ký tên và email ở https://statsbomb.com/resource-centre — chủ site tự đăng ký.

## Cách làm lại / cập nhật
```bash
node scripts/statsbomb-heatmaps.mjs lineups   # tải đội hình mọi trận nam, ghép tên + quốc tịch với cầu thủ của site
node scripts/statsbomb-heatmaps.mjs events    # tải sự kiện các trận có cầu thủ của site, gộp thành lưới (chạy tiếp được)
node scripts/statsbomb-heatmaps.mjs build     # ghi src/data/heatmaps/<slug>.json
```
Trên máy có proxy, đặt `NODE_USE_ENV_PROXY=1`. StatsBomb thêm trận mới → xoá `.cache/statsbomb/matches` và `index.json` rồi chạy lại.

## Cách tính
- Lưới 24 × 16 ô trên sân 120 × 80 (hệ toạ độ StatsBomb; đội luôn tấn công từ trái sang phải, không cần lật).
- "Mọi pha bóng": mọi sự kiện có toạ độ của cầu thủ (chuyền, nhận bóng, dẫn bóng, rê, sút, tranh chấp, đoạt bóng, pressing…), bỏ các sự kiện hệ thống.
- "Cú sút": cú sút không tính phạt đền; ô có bàn thắng được viền.
- Khớp cầu thủ: **tên (đầy đủ hoặc biệt danh) và quốc tịch cùng khớp**; trùng nhiều người hoặc không khớp thì bỏ — thà thiếu còn hơn nhầm.
- Cầu thủ có dưới 300 pha bóng trong dữ liệu thì không hiện bản đồ.

## Giới hạn
Dữ liệu mở chỉ gồm một phần số trận (mùa 2015/16 của 4 giải lớn, La Liga của Barcelona thời Messi, World Cup 2018/2022, Euro 2020/2024,
Copa América 2024, AFCON 2023, một số mùa Bundesliga, Ligue 1, MLS…). Vì vậy **mỗi bản đồ luôn ghi số trận và các mùa** nó dựa trên;
không phải cả sự nghiệp. Cầu thủ không có trong dữ liệu (vd. Haaland) thì không có mục này.
