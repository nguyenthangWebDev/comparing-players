// Build bản xem trước dùng đường dẫn tương đối (để chạy dưới một đường dẫn con bất kỳ).
// Chạy: npm run build:preview → thư mục dist-preview/
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const OUT = 'dist-preview';
execSync(`npx astro build --outDir ${OUT}`, { stdio: 'inherit', env: { ...process.env, PUBLIC_RELATIVE_LINKS: '1' } });

// Astro vẫn ghi tài nguyên của nó là "/assets/..." → bỏ "/" đầu; <base> trong trang lo phần còn lại.
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
// Stylesheet được nhúng thẳng vào trang: trình duyệt tải trước CSS trước khi <base> kịp đặt.
for (const f of walk(OUT).filter((f) => f.endsWith('.html'))) {
  const s = readFileSync(f, 'utf8')
    .replace(/<link rel="stylesheet" href="\/(assets\/[^"]+\.css)">/g, (_, css) => `<style>${readFileSync(join(OUT, css), 'utf8')}</style>`)
    .replace(/(["'(])\/assets\//g, '$1assets/');
  writeFileSync(f, s);
}
console.log(`Xong: ${OUT}/`);
