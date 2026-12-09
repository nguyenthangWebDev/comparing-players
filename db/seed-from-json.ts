/**
 * Nạp các file src/data/players/*.json vào CSDL (lần đầu, hoặc khi CSDL còn trống trên CI).
 *   npm run db:seed              # chỉ nạp khi CSDL chưa có cầu thủ nào
 *   npm run db:seed -- --force   # nạp đè: cầu thủ nào khác bản JSON sẽ được cập nhật
 */
import { readFileSync, readdirSync } from 'node:fs';
import { openDb } from './client';
import { migrate } from './migrate';
import { playerIndex, savePlayer } from './repo';

const DIR = 'src/data/players';
const db = await openDb();
await migrate(db);
const existing = await playerIndex(db);
if (existing.length && !process.argv.includes('--force')) {
  console.log(`CSDL đã có ${existing.length} cầu thủ — bỏ qua (dùng --force để nạp đè).`);
} else {
  const count = { insert: 0, update: 0, unchanged: 0 };
  for (const f of readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()) {
    const r = await savePlayer(db, JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')), { source: 'seed-json' });
    count[r.action]++;
  }
  console.log(`Nạp từ JSON: thêm ${count.insert}, cập nhật ${count.update}, không đổi ${count.unchanged}.`);
}
await db.close();
