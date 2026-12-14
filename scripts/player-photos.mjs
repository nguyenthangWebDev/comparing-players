/**
 * Lấy ảnh đại diện cầu thủ từ Wikipedia (chỉ ảnh có giấy phép tự do: pilicense=free) và ghi src/data/photos.json.
 * Chỉ lưu đường dẫn ảnh thu nhỏ + tên tệp trên Wikimedia Commons (để ghi công); không tải ảnh về repo.
 * Chạy: NODE_USE_ENV_PROXY=1 node scripts/player-photos.mjs
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const UA = 'comparing-players-data-import/0.1';
const dir = 'src/data/players';
const players = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')));
const titleOf = (p) => decodeURIComponent((p.dataSource?.url ?? '').split('/wiki/')[1] ?? '').replace(/_/g, ' ');
const bySlug = new Map(players.map((p) => [p.slug, titleOf(p)]).filter(([, t]) => t));

const out = {};
const entries = [...bySlug];
for (let i = 0; i < entries.length; i += 40) {
  const batch = entries.slice(i, i + 40);
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', redirects: '1', prop: 'pageimages',
    piprop: 'thumbnail|name', pithumbsize: '480', pilicense: 'free', titles: batch.map(([, t]) => t).join('|'),
  });
  let json;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, { headers: { 'User-Agent': UA } });
    if (res.ok) { json = await res.json(); break; }
    if (attempt >= 6 || (res.status !== 429 && res.status < 500)) throw new Error(`HTTP ${res.status}`);
    const wait = Number(res.headers.get('retry-after')) || 5 * 2 ** attempt;
    console.log(`HTTP ${res.status}, chờ ${wait}s…`);
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
  const norm = new Map((json.query.normalized ?? []).map((n) => [n.from, n.to]));
  const redir = new Map((json.query.redirects ?? []).map((n) => [n.from, n.to]));
  const pages = new Map(json.query.pages.map((p) => [p.title, p]));
  for (const [slug, title] of batch) {
    let t = norm.get(title) ?? title;
    t = redir.get(t) ?? t;
    const pg = pages.get(t);
    if (pg?.thumbnail && pg.pageimage) {
      out[slug] = { src: pg.thumbnail.source, file: pg.pageimage, w: pg.thumbnail.width, h: pg.thumbnail.height };
    }
  }
  await new Promise((r) => setTimeout(r, 1500));
}
const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync('src/data/photos.json', JSON.stringify(sorted, null, 1) + '\n');
console.log(`${Object.keys(sorted).length}/${players.length} cầu thủ có ảnh tự do`);
