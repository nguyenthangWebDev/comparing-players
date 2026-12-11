/**
 * Sao lưu / khôi phục TOÀN BỘ dữ liệu CSDL (mọi bảng, trừ schema_migrations) thành một file JSON nén.
 * Dùng khi cài lại máy hoặc chuyển từ PGlite sang Postgres (Supabase…). Chạy được trên cả hai loại CSDL.
 *   npm run db:backup  -- --out backup/db-backup.json.gz
 *   npm run db:restore -- backup/db-backup.json.gz
 */
import type { Db } from './client';

export interface Backup {
  format: 'comparing-players-db-backup';
  version: 1;
  createdAt: string;
  /** Các migration đã áp ở CSDL nguồn — khôi phục vào CSDL có cùng cấu trúc. */
  migrations: string[];
  tables: Record<string, unknown[]>;
}

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

async function baseTables(db: Db): Promise<string[]> {
  const rows = await db.query<{ table_name: string }>(
    `select table_name from information_schema.tables
     where table_schema = 'public' and table_type = 'BASE TABLE' and table_name <> 'schema_migrations'
     order by table_name`);
  return rows.map((r) => r.table_name);
}

/** Thứ tự bảng sao cho bảng được tham chiếu (khóa ngoài) đứng trước. */
async function fkOrder(db: Db, tables: string[]): Promise<string[]> {
  const deps = await db.query<{ child: string; parent: string }>(
    `select c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent
     from pg_constraint c join pg_namespace n on n.oid = c.connamespace
     where c.contype = 'f' and n.nspname = 'public'`);
  const strip = (s: string) => s.replace(/^public\./, '').replace(/^"(.*)"$/, '$1');
  const parents = new Map(tables.map((t) => [t, new Set<string>()]));
  for (const d of deps) {
    const child = strip(d.child), parent = strip(d.parent);
    if (child !== parent && parents.has(child) && parents.has(parent)) parents.get(child)!.add(parent);
  }
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (t: string, path: Set<string>) => {
    if (seen.has(t)) return;
    if (path.has(t)) throw new Error(`Vòng khóa ngoài quanh bảng ${t}`);
    path.add(t);
    for (const p of parents.get(t)!) visit(p, path);
    path.delete(t);
    seen.add(t);
    out.push(t);
  };
  for (const t of tables) visit(t, new Set());
  return out;
}

export async function backupDb(db: Db): Promise<Backup> {
  const tables: Backup['tables'] = {};
  for (const t of await baseTables(db)) {
    // json_agg giữ đúng kiểu (jsonb, ngày giờ, số lớn) dưới dạng JSON; khôi phục lại bằng json_populate_recordset
    const [r] = await db.query<{ rows: unknown }>(`select coalesce(json_agg(x), '[]'::json)::text as rows from ${ident(t)} x`);
    tables[t] = JSON.parse(String(r.rows));
  }
  const migrations = (await db.query<{ version: string }>('select version from schema_migrations order by version')).map((r) => r.version);
  return { format: 'comparing-players-db-backup', version: 1, createdAt: new Date().toISOString(), migrations, tables };
}

/**
 * Ghi đè dữ liệu của CSDL (đã migrate) bằng bản sao lưu, trong một giao dịch: lỗi giữa chừng thì không đổi gì.
 * Trả về số dòng từng bảng.
 */
export async function restoreDb(db: Db, b: Backup): Promise<Record<string, number>> {
  if (b.format !== 'comparing-players-db-backup' || b.version !== 1) throw new Error('Không phải file sao lưu của dự án này.');
  const applied = (await db.query<{ version: string }>('select version from schema_migrations')).map((r) => r.version);
  const missing = b.migrations.filter((m) => !applied.includes(m));
  if (missing.length) throw new Error(`CSDL đích thiếu migration: ${missing.join(', ')} — cập nhật code (git pull) rồi chạy lại.`);
  const tables = await baseTables(db);
  const unknown = Object.keys(b.tables).filter((t) => !tables.includes(t));
  if (unknown.length) throw new Error(`Bản sao lưu có bảng không tồn tại: ${unknown.join(', ')}`);
  const order = await fkOrder(db, tables);
  const counts: Record<string, number> = {};
  await db.transaction(async (tx) => {
    await tx.exec(`truncate ${order.map(ident).join(', ')} cascade`);
    for (const t of order) {
      const rows = b.tables[t] ?? [];
      counts[t] = rows.length;
      if (!rows.length) continue;
      await tx.query(
        `insert into ${ident(t)} overriding system value select * from json_populate_recordset(null::${ident(t)}, $1::json)`,
        [JSON.stringify(rows)]);
    }
    // Đặt lại bộ đếm id để dòng thêm sau không trùng id đã khôi phục
    const seqCols = await tx.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name from information_schema.columns
       where table_schema = 'public' and (is_identity = 'YES' or column_default like 'nextval(%')`);
    for (const c of seqCols) {
      await tx.query(
        `select setval(pg_get_serial_sequence($1, $2), coalesce((select max(${ident(c.column_name)}) from ${ident(c.table_name)}), 0) + 1, false)`,
        [ident(c.table_name), c.column_name]);
    }
  });
  return counts;
}
