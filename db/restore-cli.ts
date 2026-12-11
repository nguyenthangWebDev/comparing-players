/** npm run db:restore -- <file.json.gz> — GHI ĐÈ CSDL hiện tại bằng bản sao lưu (xem db/backup.ts). */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { restoreDb, type Backup } from './backup';
import { openDb } from './client';
import { migrate } from './migrate';

const file = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'backup/db-backup.json.gz';
const raw = readFileSync(file);
const b = JSON.parse((raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw).toString('utf8')) as Backup;
const db = await openDb();
await migrate(db);
const counts = await restoreDb(db, b);
await db.close();
console.log(`Đã khôi phục từ ${file} (sao lưu lúc ${b.createdAt})\n  ` +
  Object.entries(counts).filter(([, n]) => n).map(([t, n]) => `${t} ${n}`).join(', '));
console.log('Chạy tiếp: npm run db:export (để file JSON khớp với CSDL), rồi npm run local.');
