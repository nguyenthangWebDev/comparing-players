// @ts-check
import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  // TODO: đổi thành tên miền thật trước khi triển khai (dùng cho canonical, sitemap, OG)
  site: 'https://example.com',
  trailingSlash: 'always',
  integrations: [preact(), sitemap()],
});
