/** npm run db:backup -- [--out <file.json.gz>] — sao lưu toàn bộ CSDL (xem db/backup.ts). */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { backupDb } from './backup';
import { openDb } from './client';
import { migrate } from './migrate';

const i = process.argv.indexOf('--out');
const out = i > 0 ? process.argv[i + 1] : 'backup/db-backup.json.gz';
const db = await openDb();
await migrate(db);
const b = await backupDb(db);
await db.close();
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, gzipSync(JSON.stringify(b)));
const summary = Object.entries(b.tables).filter(([, r]) => r.length).map(([t, r]) => `${t} ${r.length}`).join(', ');
console.log(`Đã sao lưu vào ${out}\n  ${summary}`);
