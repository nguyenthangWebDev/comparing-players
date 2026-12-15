/** Xem nhật ký cập nhật gần đây:  npm run db:log [-- 100] */
import { openDb } from './client';
import { migrate } from './migrate';
import { recentLog } from './repo';

const db = await openDb();
await migrate(db);
for (const e of (await recentLog(db, Number(process.argv[2] ?? 30))).reverse()) {
  console.log(`${e.at.slice(0, 19).replace('T', ' ')}  ${e.action.padEnd(6)}  ${e.slug.padEnd(22)} ${e.source.padEnd(10)} ${JSON.stringify(e.summary)}`);
}
await db.close();
