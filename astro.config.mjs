// @ts-check
import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  // TODO: đổi thành tên miền thật trước khi triển khai (dùng cho canonical, sitemap, OG)
  site: 'https://example.com',
  trailingSlash: 'always',
  // Bản xem trước (npm run build:preview) không được dùng thư mục bắt đầu bằng "_"
  build: { assets: process.env.PUBLIC_RELATIVE_LINKS === '1' ? 'assets' : '_astro' },
  integrations: [preact(), sitemap()],
});
