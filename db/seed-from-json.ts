/**
 * Nạp các file src/data/players/*.json vào CSDL (lần đầu, trên CI, hoặc sau khi git pull có dữ liệu mới).
 *   npm run db:seed              # đồng bộ: thêm cầu thủ chưa có; cập nhật người mà bản JSON không cũ hơn CSDL
 *   npm run db:seed -- --force   # nạp đè mọi cầu thủ theo bản JSON
 *
 * "Không cũ hơn" so theo dataSource.updatedAt: CSDL cục bộ vừa được nhập mới hơn (chưa xuất ra JSON)
 * thì giữ nguyên, còn JSON mới kéo về từ git thì được nạp vào.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { openDb } from './client';
import { migrate } from './migrate';
import { loadPlayer, playerIndex, savePlayer } from './repo';
import type { Player } from '../src/lib/schema';

const DIR = 'src/data/players';
const db = await openDb();
await migrate(db);
const FORCE = process.argv.includes('--force');
const known = new Set((await playerIndex(db)).map((p) => p.slug));
const count = { insert: 0, update: 0, unchanged: 0, kept: 0 };
for (const f of readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()) {
  const json = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')) as Player;
  if (!FORCE && known.has(json.slug)) {
    const current = await loadPlayer(db, json.slug);
    if (current && current.dataSource.updatedAt > json.dataSource.updatedAt) { count.kept++; continue; }
  }
  const r = await savePlayer(db, json, { source: 'seed-json' });
  count[r.action]++;
}
console.log(`Nạp từ JSON: thêm ${count.insert}, cập nhật ${count.update}, không đổi ${count.unchanged}`
  + (count.kept ? `, giữ bản CSDL mới hơn ${count.kept}` : '') + '.');
await db.close();
