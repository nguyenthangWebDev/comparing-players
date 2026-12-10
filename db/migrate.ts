/** Áp các file db/migrations/*.sql chưa chạy, theo thứ tự tên. Chạy lại nhiều lần không sao. */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { openDb, type Db } from './client';

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'migrations');

/** upTo: chỉ áp tới file này (dùng trong test chuyển đổi cấu trúc). */
export async function migrate(db: Db, opts: { upTo?: string } = {}): Promise<string[]> {
  await db.exec('create table if not exists schema_migrations (version text primary key, applied_at timestamptz not null default now())');
  const done = new Set((await db.query<{ version: string }>('select version from schema_migrations')).map((r) => r.version));
  const applied: string[] = [];
  for (const file of readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort()) {
    if (opts.upTo && file > opts.upTo) break;
    if (done.has(file)) continue;
    await db.transaction(async (tx) => {
      await tx.exec(readFileSync(join(DIR, file), 'utf8'));
      await tx.query('insert into schema_migrations (version) values ($1)', [file]);
    });
    applied.push(file);
  }
  return applied;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const db = await openDb();
  const applied = await migrate(db);
  console.log(applied.length ? `Đã áp: ${applied.join(', ')}` : 'CSDL đã ở phiên bản mới nhất.');
  await db.close();
}
