/**
 * Nạp các file src/data/players/*.json vào CSDL (lần đầu, trên CI, hoặc sau khi git pull có dữ liệu mới).
 *   npm run db:seed              # đồng bộ: thêm cầu thủ chưa có; nạp lại người có file JSON đã đổi
 *   npm run db:seed -- --force   # nạp đè mọi cầu thủ theo bản JSON
 *
 * File JSON đổi so với lần đồng bộ trước (vd. sau git pull) thì được nạp vào; file không đổi thì giữ bản trong
 * CSDL (có thể đang có việc chưa xuất, vd. enrich). Xem shouldLoadJson trong json-sync.ts.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { openDb } from './client';
import { migrate } from './migrate';
import { playerIndex, savePlayer } from './repo';
import { markSynced, sha256, shouldLoadJson, syncedHashes } from './json-sync';
import type { Player } from '../src/lib/schema';

const DIR = 'src/data/players';
const db = await openDb();
await migrate(db);
const FORCE = process.argv.includes('--force');
const known = new Set((await playerIndex(db)).map((p) => p.slug));
const synced = await syncedHashes(db);
const count = { insert: 0, update: 0, unchanged: 0, kept: 0 };
for (const f of readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()) {
  const text = readFileSync(`${DIR}/${f}`, 'utf8');
  const json = JSON.parse(text) as Player;
  if (!shouldLoadJson({ inDb: known.has(json.slug), force: FORCE, synced: synced.get(json.slug), current: sha256(text) })) {
    count.kept++;
    continue;
  }
  const r = await savePlayer(db, json, { source: 'seed-json' });
  await markSynced(db, json.slug, text);
  count[r.action]++;
}
console.log(`Nạp từ JSON: thêm ${count.insert}, cập nhật ${count.update}, không đổi ${count.unchanged}`
  + (count.kept ? `, file không đổi (giữ bản CSDL) ${count.kept}` : '') + '.');
await db.close();
