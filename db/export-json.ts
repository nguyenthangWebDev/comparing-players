/**
 * Xuất CSDL ra src/data/players/*.json để web (dựng tĩnh) đọc. CSDL là nguồn chính;
 * các file JSON chỉ là bản xuất ra — đừng sửa tay, sửa trong CSDL rồi chạy lại lệnh này.
 *   npm run db:export             # ghi file của mọi cầu thủ trong CSDL
 *   npm run db:export -- --prune  # xóa luôn file của cầu thủ không còn trong CSDL
 */
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { openDb } from './client';
import { migrate } from './migrate';
import { loadPlayers } from './repo';
import { markSynced } from './json-sync';
import { player as playerSchema } from '../src/lib/schema';

const DIR = 'src/data/players';
const db = await openDb();
await migrate(db);
const players = await loadPlayers(db);
if (!players.length) {
  console.error('CSDL trống — không xuất gì (chạy npm run db:seed trước).');
  await db.close();
  process.exit(1);
}

// Kiểm tra lại trước khi ghi: CSDL có vấn đề thì dừng, không bao giờ ghi file hỏng cho web
const bad = players.flatMap((p) => { const r = playerSchema.safeParse(p); return r.success ? [] : [`${p.slug}: ${r.error.issues[0]?.message}`]; });
if (bad.length) {
  console.error(`Dữ liệu trong CSDL không hợp lệ — không xuất gì:\n  ${bad.join('\n  ')}`);
  await db.close();
  process.exit(1);
}

let written = 0;
for (const p of players) {
  const file = `${DIR}/${p.slug}.json`;
  const text = JSON.stringify(p, null, 2) + '\n';
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) { writeFileSync(file, text); written++; }
  await markSynced(db, p.slug, text);
  const log = `src/data/matches/${p.slug}.json`;
  if (!existsSync(log)) writeFileSync(log, JSON.stringify({ player: p.slug, matches: [] }, null, 2) + '\n');
}
await db.close();
const slugs = new Set(players.map((p) => p.slug));
const stale = readdirSync(DIR).filter((f) => f.endsWith('.json') && !slugs.has(f.slice(0, -5)));
if (stale.length && process.argv.includes('--prune')) for (const f of stale) rmSync(`${DIR}/${f}`);
console.log(`Xuất ${players.length} cầu thủ (${written} file thay đổi).` +
  (stale.length ? ` ${stale.length} file không có trong CSDL${process.argv.includes('--prune') ? ' — đã xóa' : ': ' + stale.join(', ')}.` : ''));
